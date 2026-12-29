import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Text, TextInput, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import ProductCard from "@/components/ProductCard";
import { Button } from "@/components/StoreUI";
import { remote, productService, type CatalogPage } from "@/services/productService";
import { gridColumns } from "@/store/config";
import { useStoreTheme } from "@/store/theme";

export default function HomeScreen() {
  const { colors, store, ui } = useStoreTheme();
  const { width, fontScale } = useWindowDimensions();
  const columns = gridColumns(store, width, fontScale);
  const list = useRef<FlatList>(null);
  const [result, setResult] = useState<CatalogPage>();
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(true);
  const [attempt, retry] = useState(0);

  useEffect(() => {
    let active = true;
    productService.catalog(page, query, category)
      .then(data => {
        if (active) {
          setResult(data);
          list.current?.scrollToOffset({ offset: 0, animated: false });
        }
      })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [attempt, category, query, page]);

  function reload() {
    setBusy(true);
    setFailed(false);
    retry(n => n + 1);
  }
  function submit() {
    setQuery(search.trim());
    setPage(1);
    reload();
  }
  if (!result && busy) return <ActivityIndicator accessibilityLabel="Loading products" />;
  const choices = ["", ...(result?.categories ?? [])];
  const pages = result ? Math.ceil(result.total / result.limit) : 0;
  return (
    <FlatList ref={list} style={ui.page} contentContainerStyle={ui.content}
      key={columns} numColumns={columns} columnWrapperStyle={columns > 1 ? { gap: 12 } : undefined}
      data={failed ? [] : result?.items} keyExtractor={item => item.id}
      refreshing={busy} onRefresh={reload}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={<View style={{ gap: 16 }}>
        {remote && <View style={ui.row}><Button outline text="My orders" onPress={()=>router.push("/orders")}/></View>}
        {!!store.logo && <Image source={store.logo} contentFit="contain" accessible={false}
          style={{ height: 60, width: 160 }} />}
        <View style={ui.row}>
          <TextInput accessibilityLabel="Search products" placeholder="Search products"
            placeholderTextColor={colors.muted} value={search} onChangeText={setSearch} maxLength={100}
            returnKeyType="search" onSubmitEditing={submit}
            style={[ui.body, ui.panel, { flex: 1, minWidth: 160, borderWidth: 1, borderColor: colors.muted }]} />
          <Button text="Search" onPress={submit} />
        </View>
        {store.sections.map(section => {
          if (section === "banner") return (
            <View key={section} style={[ui.panel, { backgroundColor: colors.accent, padding: 24 }]}>
              <Text accessibilityRole="header" style={[ui.title, { color: colors.paper }]}>{store.banner.title}</Text>
              <Text style={[ui.body, { color: colors.paper }]}>{store.banner.subtitle}</Text>
            </View>
          );
          if (section === "categories") return (
            <View key={section} style={ui.row}>
              {choices.map(choice => <Button key={choice} text={choice || "All"}
                selected={category === choice} outline={category !== choice}
                onPress={() => { setCategory(choice); setPage(1); reload(); }} />)}
            </View>
          );
          return <Text key={section} accessibilityRole="header" accessibilityLiveRegion="polite"
            style={ui.heading}>{category || "All products"} ({result?.total ?? 0})</Text>;
        })}
      </View>}
      ListEmptyComponent={failed ? <View style={ui.content}>
        <Text accessibilityRole="alert" style={ui.body}>Unable to load products.</Text>
        <Button text="Retry" onPress={reload} />
      </View> : <Text style={ui.body}>No matching products.</Text>}
      ListFooterComponent={pages > 1 || page > 1 ? <View style={ui.row}>
        <Button outline text="Previous" disabled={page <= 1 || busy} onPress={() => { setPage(page - 1); reload(); }} />
        <Text style={ui.body}>Page {page} of {pages}</Text>
        <Button text="Next" disabled={page >= pages || busy} onPress={() => { setPage(page + 1); reload(); }} />
      </View> : undefined}
      renderItem={({ item }) => (
        <View style={{ flex: 1 / columns }}><ProductCard product={item} /></View>
      )}
    />
  );
}

"use client";
import { useMemo } from "react";
import { categoryLabel, searchKey } from "@/lib/media";
import { DropdownSelect } from "./dropdown-select";

export function CategorySelect({
  categories,
  value,
  onChange,
  label = "Categoria",
  fullLabel = false,
}: {
  categories: string[];
  value: string;
  onChange: (value: string) => void;
  label?: string;
  fullLabel?: boolean;
}) {
  const options = useMemo(() => {
    const items = categories.map((category) => ({
      value: category,
      label: fullLabel ? category : categoryLabel(category),
    }));
    const isDailyGames = (category: string) =>
      searchKey(categoryLabel(category)).trim() === "jogos do dia";
    return [
      ...items.filter((item) => isDailyGames(item.value)),
      { value: "", label: "Todas as categorias" },
      ...items.filter((item) => !isDailyGames(item.value)),
    ];
  }, [categories, fullLabel]);
  return (
    <DropdownSelect
      className="category-select"
      options={options}
      value={value}
      onChange={onChange}
      label={label}
      search={{
        label: "Buscar categoria",
        placeholder: "Buscar categoria…",
        empty: "Nenhuma categoria encontrada.",
      }}
    />
  );
}

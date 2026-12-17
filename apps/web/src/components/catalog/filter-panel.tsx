"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import type { CategoryView, FilterView } from "@/lib/catalog";

const COLLAPSED_OPTIONS = 6;
const NUMBER = /^\d{1,6}([.,]\d{1,2})?$/;

type Filters = Record<string, string[]>;

function ChoiceFilter({
  filter,
  filters,
  onChange,
}: {
  filter: Extract<FilterView, { kind: "choice" }>;
  filters: Filters;
  onChange: (next: Filters) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const selected = new Set(filters[filter.param] ?? []);
  const collapsible = filter.options.length > COLLAPSED_OPTIONS;
  const visible =
    collapsible && !expanded
      ? filter.options.filter((o, i) => i < COLLAPSED_OPTIONS || selected.has(o.value))
      : filter.options;
  const toggle = (value: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(value);
    else next.delete(value);
    onChange({ ...filters, [filter.param]: [...next] });
  };
  if (filter.options.length === 0) return null;
  return (
    <fieldset className="flex min-w-0 flex-col gap-0.5">
      <legend className="mb-1 font-display text-base font-bold text-ink">{filter.label}</legend>
      {visible.map((option) => (
        <label key={option.value} className="flex min-h-9 items-center gap-2.5 text-ink">
          <input
            type="checkbox"
            className="size-[18px] shrink-0 accent-carmin"
            checked={selected.has(option.value)}
            disabled={option.count === 0 && !selected.has(option.value)}
            onChange={(e) => toggle(option.value, e.target.checked)}
          />
          <span>
            {option.label} <span className="text-muted">({option.count})</span>
          </span>
        </label>
      ))}
      {collapsible ? (
        <button
          type="button"
          className="w-fit py-1 text-left text-sm font-semibold text-carmin-text underline"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Voir moins" : `Voir plus (${filter.options.length - COLLAPSED_OPTIONS})`}
        </button>
      ) : null}
    </fieldset>
  );
}

function RangeInput({
  id,
  label,
  placeholder,
  value,
  onCommit,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const commit = () => {
    const clean = draft.trim().replace(",", ".");
    if (clean === value) return;
    if (clean === "" || NUMBER.test(clean)) onCommit(clean);
    else setDraft(value);
  };
  return (
    <div className="flex flex-1 flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted">
        {label}
      </label>
      <Input
        id={id}
        inputMode="decimal"
        value={draft}
        placeholder={placeholder}
        maxLength={9}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
        }}
      />
    </div>
  );
}

function RangeFilter({
  filter,
  filters,
  onChange,
}: {
  filter: Extract<FilterView, { kind: "range" }>;
  filters: Filters;
  onChange: (next: Filters) => void;
}) {
  const set = (param: string, value: string) => {
    const next = { ...filters };
    if (value === "") delete next[param];
    else next[param] = [value];
    onChange(next);
  };
  return (
    <fieldset className="flex min-w-0 flex-col gap-0.5">
      <legend className="mb-1 font-display text-base font-bold text-ink">
        {filter.label} ({filter.unit})
      </legend>
      <div className="flex gap-2">
        <RangeInput
          id={`min-${filter.key}`}
          label="Min"
          placeholder={filter.min === null ? "" : String(filter.min)}
          value={filters[filter.paramMin]?.[0] ?? ""}
          onCommit={(v) => set(filter.paramMin, v)}
        />
        <RangeInput
          id={`max-${filter.key}`}
          label="Max"
          placeholder={filter.max === null ? "" : String(filter.max)}
          value={filters[filter.paramMax]?.[0] ?? ""}
          onCommit={(v) => set(filter.paramMax, v)}
        />
      </div>
    </fieldset>
  );
}

export function FilterPanel({
  category,
  filters,
  onChange,
}: {
  category: CategoryView;
  filters: Filters;
  onChange: (next: Filters) => void;
}) {
  const clean = (next: Filters) =>
    onChange(Object.fromEntries(Object.entries(next).filter(([, v]) => v.length > 0)));
  return (
    <div className="flex flex-col gap-4">
      {category.filters.map((filter) => (
        <div key={filter.key} className="border-t border-line pt-3">
          {filter.kind === "choice" ? (
            <ChoiceFilter filter={filter} filters={filters} onChange={clean} />
          ) : filter.kind === "range" ? (
            <RangeFilter
              key={`${filter.key}-${filters[filter.paramMin]?.[0] ?? ""}-${filters[filter.paramMax]?.[0] ?? ""}`}
              filter={filter}
              filters={filters}
              onChange={clean}
            />
          ) : (
            <label className="flex min-h-9 items-center gap-2.5 text-ink">
              <input
                type="checkbox"
                className="size-[18px] shrink-0 accent-carmin"
                checked={filters[filter.param] !== undefined}
                disabled={filter.count === 0 && filters[filter.param] === undefined}
                onChange={(e) => {
                  const next = { ...filters };
                  if (e.target.checked) next[filter.param] = ["true"];
                  else delete next[filter.param];
                  clean(next);
                }}
              />
              <span>
                {filter.label} <span className="text-muted">({filter.count})</span>
              </span>
            </label>
          )}
        </div>
      ))}
    </div>
  );
}

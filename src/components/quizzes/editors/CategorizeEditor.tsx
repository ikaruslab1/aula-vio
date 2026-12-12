'use client';

import { Plus, Trash2 } from 'lucide-react';

export interface CategorizeDraftBucket {
  id: string;
  label: string;
}

export interface CategorizeDraftItem {
  uid: string;
  id?: string;
  label: string;
  category_id: string;
}

export interface CategorizeDraftState {
  categories: CategorizeDraftBucket[];
  items: CategorizeDraftItem[];
}

interface CategorizeEditorProps {
  value: CategorizeDraftState;
  onChange: (next: CategorizeDraftState) => void;
}

const BUCKET_COLORS = [
  'border-sky-500/40 bg-sky-500/10 text-sky-200',
  'border-violet-500/40 bg-violet-500/10 text-violet-200',
  'border-amber-500/40 bg-amber-500/10 text-amber-200',
  'border-emerald-500/40 bg-emerald-500/10 text-emerald-200',
] as const;

function makeUid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function CategorizeEditor({ value, onChange }: CategorizeEditorProps) {
  function addCategory() {
    if (value.categories.length >= 4) return;
    onChange({
      ...value,
      categories: [
        ...value.categories,
        { id: makeUid('cat'), label: '' },
      ],
    });
  }

  function removeCategory(catId: string) {
    if (value.categories.length <= 2) return;
    const nextCats = value.categories.filter((c) => c.id !== catId);
    const fallbackId = nextCats[0]?.id ?? '';
    onChange({
      categories: nextCats,
      items: value.items.map((it) =>
        it.category_id === catId ? { ...it, category_id: fallbackId } : it
      ),
    });
  }

  function updateCategoryLabel(catId: string, label: string) {
    onChange({
      ...value,
      categories: value.categories.map((c) =>
        c.id === catId ? { ...c, label } : c
      ),
    });
  }

  function addItem() {
    if (value.items.length >= 16) return;
    const defaultCat = value.categories[0]?.id ?? '';
    onChange({
      ...value,
      items: [
        ...value.items,
        { uid: makeUid('ci'), label: '', category_id: defaultCat },
      ],
    });
  }

  function removeItem(idx: number) {
    if (value.items.length <= 2) return;
    onChange({
      ...value,
      items: value.items.filter((_, i) => i !== idx),
    });
  }

  function updateItem(
    idx: number,
    patch: Partial<Pick<CategorizeDraftItem, 'label' | 'category_id'>>
  ) {
    onChange({
      ...value,
      items: value.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)),
    });
  }

  return (
    <div className="space-y-4">
      {/* Categorías / cubetas */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-400">
            Categorías / cubetas (2 a 4)
          </span>
          <button
            type="button"
            onClick={addCategory}
            disabled={value.categories.length >= 4}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#171B28] px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:bg-white/10 disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
            Agregar categoría ({value.categories.length}/4)
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {value.categories.map((cat, idx) => (
            <div
              key={cat.id}
              className={`flex items-center gap-2 rounded-xl border p-2 ${BUCKET_COLORS[idx % BUCKET_COLORS.length]}`}
            >
              <span className="font-mono text-[11px] font-bold opacity-80">
                #{idx + 1}
              </span>
              <input
                type="text"
                placeholder={`Nombre categoría ${idx + 1}...`}
                value={cat.label}
                onChange={(e) => updateCategoryLabel(cat.id, e.target.value)}
                className="min-w-0 flex-1 bg-transparent px-1.5 py-1.5 text-sm text-white caret-white placeholder-white/40 outline-none"
                required
              />
              <button
                type="button"
                onClick={() => removeCategory(cat.id)}
                disabled={value.categories.length <= 2}
                title="Eliminar categoría (mínimo 2)"
                className="rounded-lg p-1 text-white/60 transition hover:text-red-300 disabled:opacity-25"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Tarjetas a clasificar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-400">
            Tarjetas y categoría correcta (2 a 16)
          </span>
          <button
            type="button"
            onClick={addItem}
            disabled={value.items.length >= 16}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#171B28] px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:bg-white/10 disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
            Agregar tarjeta ({value.items.length}/16)
          </button>
        </div>

        <div className="space-y-2">
          {value.items.map((item, idx) => (
            <div
              key={item.uid}
              className="flex flex-col gap-2 rounded-xl border border-white/8 bg-[#131722] p-2.5 sm:flex-row sm:items-center"
            >
              <input
                type="text"
                placeholder={`Tarjeta #${idx + 1}...`}
                value={item.label}
                onChange={(e) => updateItem(idx, { label: e.target.value })}
                className="flex-1 rounded-lg border border-white/8 bg-[#0C0E16] px-3 py-2 text-sm text-white placeholder-zinc-600 outline-none focus:border-blue-500"
                required
              />

              <div className="flex items-center gap-2">
                <select
                  value={item.category_id}
                  onChange={(e) =>
                    updateItem(idx, { category_id: e.target.value })
                  }
                  className="rounded-lg border border-white/12 bg-[#0C0E16] px-2.5 py-2 text-xs font-medium text-zinc-200 outline-none focus:border-blue-500"
                >
                  {value.categories.map((c, cIdx) => (
                    <option key={c.id} value={c.id}>
                      {c.label.trim() || `Categoría #${cIdx + 1}`}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => removeItem(idx)}
                  disabled={value.items.length <= 2}
                  title="Quitar tarjeta (mínimo 2)"
                  className="rounded-lg p-1.5 text-zinc-500 transition hover:text-red-300 disabled:opacity-25"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

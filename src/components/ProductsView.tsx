import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Package, Plus, Search, Trash2 } from 'lucide-react';
import { deleteUserProduct, saveUserProduct } from '../lib/firestoreStore.ts';
import { useI18n } from '../lib/i18n.tsx';
import type { ProductAvailability, ProductItem } from '../shared/types.ts';

interface ProductsViewProps {
  user: User;
  products: ProductItem[];
  onProductsUpdated: (products: ProductItem[]) => void;
}

const AVAILABILITY_LABELS_EN: Record<ProductAvailability, string> = {
  in_stock: 'Available / In Stock',
  pre_order: 'Pre-Order / Lead Time',
  custom_quote: 'Custom Quote',
  unavailable: 'Out of Stock',
};

const AVAILABILITY_LABELS_RU: Record<ProductAvailability, string> = {
  in_stock: 'В наличии / Доступно',
  pre_order: 'Под заказ',
  custom_quote: 'По запросу',
  unavailable: 'Нет в наличии',
};

const AVAILABILITY_BADGE_CLASS: Record<ProductAvailability, string> = {
  in_stock: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  pre_order: 'border-amber-200 bg-amber-50 text-amber-800',
  custom_quote: 'border-blue-200 bg-blue-50 text-blue-800',
  unavailable: 'border-red-200 bg-red-50 text-red-800',
};

export const ProductsView: React.FC<ProductsViewProps> = ({
  user,
  products,
  onProductsUpdated,
}) => {
  const { lang } = useI18n();
  const isRu = lang === 'ru';
  const availabilityLabels = isRu ? AVAILABILITY_LABELS_RU : AVAILABILITY_LABELS_EN;

  const [editing, setEditing] = useState<Partial<ProductItem> | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  function flashSaved(msg: string) {
    setSaveNotice(msg);
    setTimeout(() => setSaveNotice(null), 2600);
  }

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.product_id.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.price.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    );
  }, [products, searchQuery]);

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!editing?.product_id || !editing.name || !editing.price || !editing.description) return;
    setSaving(true);
    setErrorNotice(null);
    try {
      const saved = await saveUserProduct(user.uid, editing, lang);
      const exists = products.some((p) => p.product_id === saved.product_id);
      const next = exists
        ? products.map((p) => (p.product_id === saved.product_id ? saved : p))
        : [saved, ...products];
      onProductsUpdated(next);
      setEditing(null);
      flashSaved(isRu ? 'Продукт сохранен' : 'Product saved');
    } catch (err) {
      setErrorNotice(
        err instanceof Error
          ? err.message
          : isRu
            ? 'Не удалось сохранить продукт.'
            : 'Could not save product.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteProduct(productId: string) {
    setErrorNotice(null);
    try {
      await deleteUserProduct(user.uid, productId, lang);
      onProductsUpdated(products.filter((p) => p.product_id !== productId));
      flashSaved(isRu ? 'Продукт удален' : 'Product deleted');
    } catch (err) {
      setErrorNotice(
        err instanceof Error
          ? err.message
          : isRu
            ? 'Не удалось удалить продукт.'
            : 'Could not delete product.'
      );
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700">
            <Package className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isRu ? 'База знаний ассистента' : 'Assistant Knowledge Base'}</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {isRu ? 'Продукты и услуги' : 'Products & Services'}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            {isRu
              ? 'Запишите свои товары, тарифы, наличие и характеристики. Когда клиент спросит о товаре или цене, ассистент сам подставит точные данные в ответ.'
              : 'Add your products, pricing, availability, and specs here. Whenever a customer asks about an item or price, the assistant automatically answers with these exact details.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {saveNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{saveNotice}</span>
            </span>
          )}
          <button
            type="button"
            onClick={() =>
              setEditing({
                product_id: `PROD-${products.length + 1}`,
                name: '',
                price: '',
                availability: 'in_stock',
                category: isRu ? 'Услуги' : 'Services',
                description: '',
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isRu ? 'Добавить продукт' : 'Add Product'}</span>
          </button>
        </div>
      </div>

      {errorNotice && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          {errorNotice}
        </div>
      )}

      {editing && (
        <form
          onSubmit={handleSaveProduct}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              {isRu ? 'Карточка продукта' : 'Product Details'}
            </h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              {isRu ? 'Отмена' : 'Cancel'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {isRu ? 'Название товара / услуги' : 'Product / Service Name'}
              </label>
              <input
                required
                maxLength={140}
                value={editing.name ?? ''}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                placeholder={isRu ? 'Например: Тариф Pro' : 'e.g. Billing Portal Setup'}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {isRu ? 'Цена' : 'Price'}
              </label>
              <input
                required
                maxLength={80}
                value={editing.price ?? ''}
                onChange={(e) => setEditing({ ...editing, price: e.target.value })}
                placeholder={isRu ? '9 900 ₽ / $490' : '$490 / $99/mo'}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {isRu ? 'Наличие' : 'Availability'}
              </label>
              <select
                value={editing.availability ?? 'in_stock'}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    availability: e.target.value as ProductAvailability,
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="in_stock">{availabilityLabels.in_stock}</option>
                <option value="pre_order">{availabilityLabels.pre_order}</option>
                <option value="custom_quote">{availabilityLabels.custom_quote}</option>
                <option value="unavailable">{availabilityLabels.unavailable}</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {isRu ? 'Категория' : 'Category'}
              </label>
              <input
                required
                maxLength={80}
                value={editing.category ?? ''}
                onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                placeholder={isRu ? 'Услуги' : 'Services'}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {isRu ? 'Код (SKU)' : 'SKU / Code'}
              </label>
              <input
                required
                maxLength={64}
                value={editing.product_id ?? ''}
                onChange={(e) => setEditing({ ...editing, product_id: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {isRu
                ? 'Информация, характеристики, сроки и что включено'
                : 'Product info, specs, delivery time & FAQ notes'}
            </label>
            <textarea
              required
              maxLength={2000}
              rows={3}
              value={editing.description ?? ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              placeholder={
                isRu
                  ? 'Опишите комплектацию, сроки доставки/выполнения, гарантию и ответы на частые вопросы клиентов...'
                  : 'Describe what is included, turnaround/shipping time, specs, warranty, or key details for customer replies...'
              }
              className="w-full rounded-lg border border-slate-200 p-3 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {saving
                ? isRu
                  ? 'Сохранение...'
                  : 'Saving...'
                : isRu
                  ? 'Сохранить продукт'
                  : 'Save Product'}
            </button>
          </div>
        </form>
      )}

      {/* Search bar */}
      {products.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isRu ? 'Поиск по товарам, ценам или описанию...' : 'Search products, prices, or info...'
              }
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {isRu
              ? `Показано: ${filteredProducts.length} из ${products.length}`
              : `Showing ${filteredProducts.length} of ${products.length}`}
          </span>
        </div>
      )}

      {/* Product cards */}
      {filteredProducts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-900">
            {products.length === 0
              ? isRu
                ? 'У вас пока нет добавленных продуктов'
                : 'No products added yet'
              : isRu
                ? 'Ничего не найдено по вашему запросу'
                : 'No products match your search'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {isRu
              ? 'Добавьте товары или услуги, чтобы ассистент мог сам отвечать клиентам о ценах и наличии.'
              : 'Add your products or services so the assistant can answer pricing and spec questions automatically.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredProducts.map((item) => (
            <article
              key={item.product_id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-semibold text-slate-700">
                      {item.product_id}
                    </span>
                    <span>·</span>
                    <span className="truncate">{item.category}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditing(item)}
                      className="font-medium text-slate-600 hover:text-slate-900"
                    >
                      {isRu ? 'Изменить' : 'Edit'}
                    </button>
                    <button
                      type="button"
                      aria-label={isRu ? `Удалить ${item.name}` : `Delete ${item.name}`}
                      onClick={() => void handleDeleteProduct(item.product_id)}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="mt-2.5 flex items-baseline justify-between gap-3">
                  <h2 className="text-base font-bold text-slate-950">{item.name}</h2>
                  <span className="font-mono text-sm font-bold text-blue-700 whitespace-nowrap shrink-0 tabular-nums">
                    {item.price}
                  </span>
                </div>

                <div className="mt-2">
                  <span
                    className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                      AVAILABILITY_BADGE_CLASS[item.availability] ?? AVAILABILITY_BADGE_CLASS.in_stock
                    }`}
                  >
                    {availabilityLabels[item.availability] ?? item.availability}
                  </span>
                </div>

                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  {item.description}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

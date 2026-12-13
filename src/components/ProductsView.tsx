import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Package, Plus, Search, Trash2 } from 'lucide-react';
import { deleteUserProduct, saveUserProduct } from '../lib/firestoreStore.ts';
import { tr, useI18n } from '../lib/i18n.tsx';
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

const AVAILABILITY_LABELS_UZ: Record<ProductAvailability, string> = {
  in_stock: 'Mavjud / Omborda bor',
  pre_order: 'Buyurtma asosida',
  custom_quote: 'Kelishilgan narxda',
  unavailable: 'Mavjud emas',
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
  const availabilityLabels =
    lang === 'ru'
      ? AVAILABILITY_LABELS_RU
      : lang === 'uz'
        ? AVAILABILITY_LABELS_UZ
        : AVAILABILITY_LABELS_EN;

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
      flashSaved(
        tr(lang, {
          en: 'Product saved',
          ru: 'Продукт сохранен',
          uz: 'Mahsulot saqlandi',
        })
      );
    } catch (err) {
      setErrorNotice(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Could not save product.',
              ru: 'Не удалось сохранить продукт.',
              uz: 'Mahsulotni saqlab bo‘lmadi.',
            })
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteProduct(productId: string) {
    setErrorNotice(null);
    try {
      await deleteUserProduct(user.uid, productId);
      onProductsUpdated(products.filter((p) => p.product_id !== productId));
      flashSaved(
        tr(lang, {
          en: 'Product deleted',
          ru: 'Продукт удален',
          uz: 'Mahsulot o‘chirildi',
        })
      );
    } catch (err) {
      setErrorNotice(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Could not delete product.',
              ru: 'Не удалось удалить продукт.',
              uz: 'Mahsulotni o‘chirib bo‘lmadi.',
            })
      );
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-5 sm:space-y-8 sm:px-6 sm:py-8">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:pb-5">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700">
            <Package className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {tr(lang, {
                en: 'Assistant Knowledge Base',
                ru: 'База знаний ассистента',
                uz: 'Yordamchi bilimlar bazasi',
              })}
            </span>
          </div>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            {tr(lang, {
              en: 'Products & Services',
              ru: 'Продукты и услуги',
              uz: 'Mahsulotlar va xizmatlar',
            })}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            {tr(lang, {
              en: 'Add your products, pricing, availability, and specs here. Whenever a customer asks about an item or price, the assistant automatically answers with these exact details.',
              ru: 'Запишите свои товары, тарифы, наличие и характеристики. Когда клиент спросит о товаре или цене, ассистент сам подставит точные данные в ответ.',
              uz: 'Mahsulotlar, narxlar, mavjudlik va tavsiflarni shu yerga qo‘shing. Mijoz mahsulot yoki narx haqida so‘raganda, yordamchi shu aniq ma’lumotlar bilan javob yozadi.',
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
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
                category: tr(lang, { en: 'Services', ru: 'Услуги', uz: 'Xizmatlar' }),
                description: '',
              })
            }
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 sm:min-h-0 sm:w-auto"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {tr(lang, {
                en: 'Add Product',
                ru: 'Добавить продукт',
                uz: 'Mahsulot qo‘shish',
              })}
            </span>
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
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              {tr(lang, {
                en: 'Product Details',
                ru: 'Карточка продукта',
                uz: 'Mahsulot ma’lumotlari',
              })}
            </h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              {tr(lang, { en: 'Cancel', ru: 'Отмена', uz: 'Bekor qilish' })}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, {
                  en: 'Product / Service Name',
                  ru: 'Название товара / услуги',
                  uz: 'Mahsulot / Xizmat nomi',
                })}
              </label>
              <input
                required
                maxLength={140}
                value={editing.name ?? ''}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                placeholder={tr(lang, {
                  en: 'e.g. Billing Portal Setup',
                  ru: 'Например: Тариф Pro',
                  uz: 'Masalan: Sayt yaratish paketi',
                })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, { en: 'Price', ru: 'Цена', uz: 'Narxi' })}
              </label>
              <input
                required
                maxLength={80}
                value={editing.price ?? ''}
                onChange={(e) => setEditing({ ...editing, price: e.target.value })}
                placeholder={tr(lang, {
                  en: '$490 / $99/mo',
                  ru: '9 900 ₽ / $490',
                  uz: '$490 / 5 000 000 so‘m',
                })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, { en: 'Availability', ru: 'Наличие', uz: 'Mavjudligi' })}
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
                {tr(lang, { en: 'Category', ru: 'Категория', uz: 'Toifa' })}
              </label>
              <input
                required
                maxLength={80}
                value={editing.category ?? ''}
                onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                placeholder={tr(lang, { en: 'Services', ru: 'Услуги', uz: 'Xizmatlar' })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, { en: 'SKU / Code', ru: 'Код (SKU)', uz: 'Kod (SKU)' })}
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
              {tr(lang, {
                en: 'Product info, specs, delivery time & FAQ notes',
                ru: 'Информация, характеристики, сроки и что включено',
                uz: 'Mahsulot ma’lumotlari, muddati va shartlari',
              })}
            </label>
            <textarea
              required
              maxLength={2000}
              rows={3}
              value={editing.description ?? ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              placeholder={tr(lang, {
                en: 'Describe what is included, turnaround/shipping time, specs, warranty, or key details for customer replies...',
                ru: 'Опишите комплектацию, сроки доставки/выполнения, гарантию и ответы на частые вопросы клиентов...',
                uz: 'Ichiga nimalar kirishi, bajarish/yetkazish muddati, kafolat va mijozlar tez-tez so‘raydigan tafsilotlarni yozing...',
              })}
              className="w-full rounded-lg border border-slate-200 p-3 text-base sm:text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] w-full rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 sm:min-h-0 sm:w-auto sm:text-xs"
            >
              {saving
                ? tr(lang, { en: 'Saving...', ru: 'Сохранение...', uz: 'Saqlanmoqda...' })
                : tr(lang, { en: 'Save Product', ru: 'Сохранить продукт', uz: 'Mahsulotni saqlash' })}
            </button>
          </div>
        </form>
      )}

      {products.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400 sm:top-2.5 sm:h-3.5 sm:w-3.5"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr(lang, {
                en: 'Search products, prices, or info...',
                ru: 'Поиск по товарам, ценам или описанию...',
                uz: 'Mahsulot, narx yoki tavsifdan qidirish...',
              })}
              className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:min-h-0 sm:text-xs"
            />
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {tr(lang, {
              en: `Showing ${filteredProducts.length} of ${products.length}`,
              ru: `Показано: ${filteredProducts.length} из ${products.length}`,
              uz: `Ko‘rsatilmoqda: ${filteredProducts.length} / ${products.length}`,
            })}
          </span>
        </div>
      )}

      {filteredProducts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-900">
            {products.length === 0
              ? tr(lang, {
                  en: 'No products added yet',
                  ru: 'У вас пока нет добавленных продуктов',
                  uz: 'Hali mahsulotlar qo‘shilmagan',
                })
              : tr(lang, {
                  en: 'No products match your search',
                  ru: 'Ничего не найдено по вашему запросу',
                  uz: 'Qidiruvingiz bo‘yicha hech narsa topilmadi',
                })}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {tr(lang, {
              en: 'Add your products or services so the assistant can answer pricing and spec questions automatically.',
              ru: 'Добавьте товары или услуги, чтобы ассистент мог сам отвечать клиентам о ценах и наличии.',
              uz: 'Yordamchi narxlar va mavjudlik haqida javob berishi uchun mahsulot yoki xizmatlaringizni qo‘shing.',
            })}
          </p>
          {products.length === 0 && (
            <button
              type="button"
              onClick={() =>
                setEditing({
                  product_id: 'PROD-1',
                  name: '',
                  price: '',
                  availability: 'in_stock',
                  category: tr(lang, { en: 'Services', ru: 'Услуги', uz: 'Xizmatlar' }),
                  description: '',
                })
              }
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {tr(lang, {
                  en: 'Add First Product',
                  ru: 'Добавить первый продукт',
                  uz: 'Birinchi mahsulotni qo‘shish',
                })}
              </span>
            </button>
          )}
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
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditing(item)}
                      className="inline-flex min-h-[36px] items-center rounded-md px-2.5 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    >
                      {tr(lang, { en: 'Edit', ru: 'Изменить', uz: 'Tahrirlash' })}
                    </button>
                    <button
                      type="button"
                      aria-label={tr(lang, {
                        en: `Delete ${item.name}`,
                        ru: `Удалить ${item.name}`,
                        uz: `${item.name}ni o‘chirish`,
                      })}
                      onClick={() => void handleDeleteProduct(item.product_id)}
                      className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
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

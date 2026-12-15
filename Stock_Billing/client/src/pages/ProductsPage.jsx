import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { useToast } from '../context/ToastContext';
import { formatINR, formatQty } from '../utils/format';

const COMMON_UNITS = ['pcs', 'kg', 'm', 'box', 'bag', 'litre', 'set'];

function validateNonNegativeNumber(raw, label, optional = false) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return optional ? null : `${label} is required`;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return `${label} must be a valid number`;
  if (num < 0) return `${label} cannot be negative`;
  return null;
}

export function ProductsPage() {
  const toast = useToast();

  const [products, setProducts] = useState([]);
  const [offers, setOffers] = useState([]);
  const [lowStock, setLowStock] = useState({ threshold: 10, count: 0, products: [] });
  const [maxDiscountPercent, setMaxDiscountPercent] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    name: '',
    unit: 'pcs',
    price: '',
    costPrice: '',
    stock: '',
  });
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [restockTarget, setRestockTarget] = useState(null);
  const [restockQty, setRestockQty] = useState('');
  const [restockError, setRestockError] = useState('');
  const [restocking, setRestocking] = useState(false);

  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', unit: '', price: '', costPrice: '' });
  const [editError, setEditError] = useState('');
  const [editing, setEditing] = useState(false);

  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [offerForm, setOfferForm] = useState({
    name: '',
    scope: 'item',
    type: 'percent',
    value: '',
    productId: '',
    minQuantity: '10',
    minBillAmount: '5000',
    validFrom: '',
    validTo: '',
  });
  const [offerError, setOfferError] = useState('');
  const [savingOffer, setSavingOffer] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [prodList, lowStockReport, offerList, health] = await Promise.all([
        api.getProducts(),
        api.getLowStockReport(),
        api.getOffers(),
        api.getHealth().catch(() => null),
      ]);
      setProducts(prodList);
      setLowStock(lowStockReport);
      setOffers(offerList);
      if (Number.isFinite(Number(health?.maxDiscountPercent))) {
        setMaxDiscountPercent(Number(health.maxDiscountPercent));
      }
    } catch (err) {
      setError(err.message || 'Failed to load products');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleAddProduct(e) {
    e.preventDefault();
    setFormError('');

    const name = form.name.trim();
    const unit = form.unit.trim();
    if (!name) return setFormError('Product name is required');
    if (!unit) return setFormError('Unit is required');

    const priceErr = validateNonNegativeNumber(form.price, 'Price');
    if (priceErr) return setFormError(priceErr);

    const costErr = validateNonNegativeNumber(form.costPrice, 'Cost price', true);
    if (costErr) return setFormError(costErr);

    const stockErr = validateNonNegativeNumber(form.stock, 'Stock');
    if (stockErr) return setFormError(stockErr);

    setSubmitting(true);
    try {
      const created = await api.createProduct({
        name,
        unit,
        price: Number(form.price),
        costPrice: form.costPrice.trim() === '' ? null : Number(form.costPrice),
        stock: Number(form.stock),
      });
      setForm({ name: '', unit: 'pcs', price: '', costPrice: '', stock: '' });
      toast.success(`Added product "${created.name}"`);
      await loadData();
    } catch (err) {
      setFormError(err.message);
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function openRestock(product) {
    setRestockTarget(product);
    setRestockQty('');
    setRestockError('');
  }

  async function handleRestockSubmit(e) {
    e.preventDefault();
    setRestockError('');

    const trimmed = String(restockQty).trim();
    const qty = Number(trimmed);
    if (!trimmed || !Number.isFinite(qty)) {
      return setRestockError('Restock quantity must be a valid number');
    }
    if (qty <= 0) {
      return setRestockError('Restock quantity must be greater than 0');
    }

    setRestocking(true);
    try {
      const updated = await api.restockProduct(restockTarget._id, qty);
      toast.success(`Restocked ${updated.name} (+${qty} ${updated.unit})`);
      setRestockTarget(null);
      await loadData();
    } catch (err) {
      setRestockError(err.message);
      toast.error(err.message);
    } finally {
      setRestocking(false);
    }
  }

  function openEdit(product) {
    setEditTarget(product);
    setEditForm({
      name: product.name,
      unit: product.unit,
      price: String(product.price),
      costPrice:
        product.costPrice !== null && product.costPrice !== undefined
          ? String(product.costPrice)
          : '',
    });
    setEditError('');
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    setEditError('');

    const name = editForm.name.trim();
    const unit = editForm.unit.trim();
    if (!name) return setEditError('Product name cannot be empty');
    if (!unit) return setEditError('Unit cannot be empty');

    const priceErr = validateNonNegativeNumber(editForm.price, 'Price');
    if (priceErr) return setEditError(priceErr);

    const costErr = validateNonNegativeNumber(editForm.costPrice, 'Cost price', true);
    if (costErr) return setEditError(costErr);

    setEditing(true);
    try {
      const updated = await api.updateProduct(editTarget._id, {
        name,
        unit,
        price: Number(editForm.price),
        costPrice: editForm.costPrice.trim() === '' ? null : Number(editForm.costPrice),
      });
      toast.success(`Updated "${updated.name}"`);
      setEditTarget(null);
      await loadData();
    } catch (err) {
      setEditError(err.message);
      toast.error(err.message);
    } finally {
      setEditing(false);
    }
  }

  async function handleCreateOffer(e) {
    e.preventDefault();
    setOfferError('');

    if (!offerForm.name.trim()) return setOfferError('Offer name is required');
    const val = Number(offerForm.value);
    if (!String(offerForm.value).trim() || !Number.isFinite(val) || val <= 0) {
      return setOfferError('Offer value must be greater than 0');
    }

    setSavingOffer(true);
    try {
      const payload = {
        name: offerForm.name.trim(),
        scope: offerForm.scope,
        type: offerForm.type,
        value: val,
        productId: offerForm.scope === 'item' && offerForm.productId ? offerForm.productId : null,
        minQuantity: offerForm.scope === 'item' ? Number(offerForm.minQuantity || 1) : 0,
        minBillAmount: offerForm.scope === 'bill' ? Number(offerForm.minBillAmount || 0) : 0,
        validFrom: offerForm.validFrom || null,
        validTo: offerForm.validTo || null,
      };
      const created = await api.createOffer(payload);
      toast.success(`Created offer "${created.name}"`);
      setOfferModalOpen(false);
      setOfferForm({
        name: '',
        scope: 'item',
        type: 'percent',
        value: '',
        productId: '',
        minQuantity: '10',
        minBillAmount: '5000',
        validFrom: '',
        validTo: '',
      });
      await loadData();
    } catch (err) {
      setOfferError(err.message);
    } finally {
      setSavingOffer(false);
    }
  }

  async function handleToggleOffer(offer) {
    try {
      const updated = await api.updateOffer(offer._id, { active: !offer.active });
      toast.success(`Offer "${updated.name}" ${updated.active ? 'activated' : 'deactivated'}`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Products &amp; Inventory</h1>
          <p className="page-subtitle">
            Manage hardware stock, cost prices, restocking, and counter offers.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setOfferError('');
            setOfferModalOpen(true);
          }}
        >
          + Create Offer
        </button>
      </div>

      <div className="products-top-grid">
        <section className="card" aria-labelledby="add-product-heading">
          <h2 id="add-product-heading" className="card-title">
            Add Product
          </h2>
          <form className="add-product-form" onSubmit={handleAddProduct} noValidate>
            <div className="form-grid">
              <label className="field">
                <span>Product Name</span>
                <input
                  type="text"
                  placeholder="e.g. Cement 50kg"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>

              <label className="field">
                <span>Unit</span>
                <input
                  type="text"
                  list="hardware-units"
                  placeholder="pcs, kg, m, box..."
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                />
                <datalist id="hardware-units">
                  {COMMON_UNITS.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </label>

              <label className="field">
                <span>Selling Price (₹)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                />
              </label>

              <label className="field">
                <span>Cost Price (₹, optional)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Optional"
                  value={form.costPrice}
                  onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                />
              </label>

              <label className="field">
                <span>Initial Stock</span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                />
              </label>
            </div>

            {formError && (
              <div className="alert alert-error" role="alert">
                {formError}
              </div>
            )}

            <div className="form-actions">
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Adding...' : 'Add Product'}
              </button>
            </div>
          </form>
        </section>

        <section className="card low-stock-panel" aria-labelledby="low-stock-heading">
          <div className="card-header-row">
            <h2 id="low-stock-heading" className="card-title">
              Low Stock Report
            </h2>
            <span className={`badge ${lowStock.count > 0 ? 'badge-warn' : 'badge-ok'}`}>
              {lowStock.count} {lowStock.count === 1 ? 'item' : 'items'} &lt; {lowStock.threshold}
            </span>
          </div>

          {loading ? (
            <LoadingState rows={3} />
          ) : error ? (
            <ErrorState message={error} onRetry={loadData} />
          ) : lowStock.products.length === 0 ? (
            <p className="muted-note">All products have healthy stock levels.</p>
          ) : (
            <ul className="low-stock-list">
              {lowStock.products.map((item) => (
                <li key={item._id} className="low-stock-item">
                  <div>
                    <div className="low-stock-name">{item.name}</div>
                    <div className="low-stock-qty">
                      {item.stock <= 0 ? (
                        <strong>Out of stock (0 {item.unit})</strong>
                      ) : (
                        <>
                          Only <strong>{formatQty(item.stock)} {item.unit}</strong> left
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => openRestock(item)}
                  >
                    Restock
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card" aria-labelledby="products-table-heading">
        <div className="card-header-row">
          <h2 id="products-table-heading" className="card-title">
            All Products ({products.length})
          </h2>
        </div>

        {loading ? (
          <LoadingState rows={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadData} />
        ) : products.length === 0 ? (
          <EmptyState
            title="No products yet, add your first one"
            description="Use the Add Product form above to stock your hardware shop."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Unit</th>
                  <th className="num">Price</th>
                  <th className="num">Cost Price</th>
                  <th className="num">Current Stock</th>
                  <th className="actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => {
                  const isOut = product.stock <= 0;
                  const isLow = !isOut && product.stock < lowStock.threshold;
                  return (
                    <tr key={product._id} className={isOut || isLow ? 'row-low-stock' : ''}>
                      <td>
                        <div className="product-name-cell">
                          <span className="fw-medium">{product.name}</span>
                          {isOut && <span className="badge badge-danger">Out of stock</span>}
                          {isLow && <span className="badge badge-warn">Low stock</span>}
                        </div>
                      </td>
                      <td>{product.unit}</td>
                      <td className="num">{formatINR(product.price)}</td>
                      <td className="num">
                        {product.costPrice !== null && product.costPrice !== undefined
                          ? formatINR(product.costPrice)
                          : '—'}
                      </td>
                      <td className="num fw-medium">
                        {formatQty(product.stock)} {product.unit}
                      </td>
                      <td className="actions-col">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            onClick={() => openRestock(product)}
                          >
                            Restock
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() => openEdit(product)}
                          >
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="offers-manager-heading">
        <div className="card-header-row">
          <div>
            <h2 id="offers-manager-heading" className="card-title">
              Offers Manager ({offers.length})
            </h2>
            <p className="muted-note">
              Percent offers are capped at {maxDiscountPercent}%. Margin protection is enforced on every bill.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              setOfferError('');
              setOfferModalOpen(true);
            }}
          >
            + New Offer
          </button>
        </div>

        {loading ? (
          <LoadingState rows={3} />
        ) : offers.length === 0 ? (
          <EmptyState
            title="No offers configured"
            description="Create item-level or bill-level offers to reward bulk buyers safely."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Offer Name</th>
                  <th>Scope</th>
                  <th>Condition</th>
                  <th className="num">Discount</th>
                  <th>Status</th>
                  <th className="actions-col">Toggle</th>
                </tr>
              </thead>
              <tbody>
                {offers.map((offer) => (
                  <tr key={offer._id}>
                    <td className="fw-medium">{offer.name}</td>
                    <td>
                      <span className="badge badge-neutral">
                        {offer.scope === 'item' ? 'Item' : 'Bill'}
                      </span>
                    </td>
                    <td>
                      {offer.scope === 'item'
                        ? `${offer.productId?.name || 'Any product'} • Min qty ${offer.minQuantity}`
                        : `Min bill ${formatINR(offer.minBillAmount)}`}
                    </td>
                    <td className="num fw-medium">
                      {offer.type === 'percent' ? `${offer.value}%` : formatINR(offer.value)}
                    </td>
                    <td>
                      <span className={`badge ${offer.active ? 'badge-ok' : 'badge-neutral'}`}>
                        {offer.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="actions-col">
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => handleToggleOffer(offer)}
                      >
                        {offer.active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {restockTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="restock-title">
          <div className="modal-card">
            <h3 id="restock-title" className="modal-title">
              Restock: {restockTarget.name}
            </h3>
            <p className="modal-subtitle">
              Current stock: <strong>{formatQty(restockTarget.stock)} {restockTarget.unit}</strong>
            </p>
            <form onSubmit={handleRestockSubmit} noValidate>
              <label className="field">
                <span>Quantity to add ({restockTarget.unit})</span>
                <input
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  placeholder="Enter quantity > 0"
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                />
              </label>

              <div className="quick-chips">
                {[5, 10, 25, 50].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() =>
                      setRestockQty((prev) => {
                        const curr = Number(prev);
                        return String((Number.isFinite(curr) && curr > 0 ? curr : 0) + preset);
                      })
                    }
                  >
                    +{preset}
                  </button>
                ))}
              </div>

              {restockError && (
                <div className="alert alert-error" role="alert">
                  {restockError}
                </div>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setRestockTarget(null)}
                  disabled={restocking}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={restocking}>
                  {restocking ? 'Updating...' : 'Add Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="edit-title">
          <div className="modal-card">
            <h3 id="edit-title" className="modal-title">
              Edit Product
            </h3>
            <form onSubmit={handleEditSubmit} noValidate>
              <div className="modal-fields">
                <label className="field">
                  <span>Product Name</span>
                  <input
                    type="text"
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  />
                </label>

                <label className="field">
                  <span>Unit</span>
                  <input
                    type="text"
                    list="hardware-units"
                    value={editForm.unit}
                    onChange={(e) => setEditForm({ ...editForm, unit: e.target.value })}
                  />
                </label>

                <label className="field">
                  <span>Selling Price (₹)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={editForm.price}
                    onChange={(e) => setEditForm({ ...editForm, price: e.target.value })}
                  />
                </label>

                <label className="field">
                  <span>Cost Price (₹, optional)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Leave blank if unknown"
                    value={editForm.costPrice}
                    onChange={(e) => setEditForm({ ...editForm, costPrice: e.target.value })}
                  />
                </label>
              </div>

              {editError && (
                <div className="alert alert-error" role="alert">
                  {editError}
                </div>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setEditTarget(null)}
                  disabled={editing}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={editing}>
                  {editing ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {offerModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="offer-modal-title">
          <div className="modal-card modal-card-wide">
            <h3 id="offer-modal-title" className="modal-title">
              Create Offer
            </h3>
            <p className="modal-subtitle">
              Percent offers cannot exceed {maxDiscountPercent}%.
            </p>
            <form onSubmit={handleCreateOffer} noValidate>
              <div className="modal-fields">
                <label className="field">
                  <span>Offer Name</span>
                  <input
                    type="text"
                    placeholder="e.g. Bulk Pipes 10+ (5% off)"
                    value={offerForm.name}
                    onChange={(e) => setOfferForm({ ...offerForm, name: e.target.value })}
                  />
                </label>

                <div className="form-grid">
                  <label className="field">
                    <span>Scope</span>
                    <select
                      value={offerForm.scope}
                      onChange={(e) => setOfferForm({ ...offerForm, scope: e.target.value })}
                    >
                      <option value="item">Item Offer</option>
                      <option value="bill">Bill Offer</option>
                    </select>
                  </label>

                  <label className="field">
                    <span>Type</span>
                    <select
                      value={offerForm.type}
                      onChange={(e) => setOfferForm({ ...offerForm, type: e.target.value })}
                    >
                      <option value="percent">Percent (%)</option>
                      <option value="flat">Flat (₹)</option>
                    </select>
                  </label>

                  <label className="field">
                    <span>{offerForm.type === 'percent' ? 'Discount (%)' : 'Discount (₹)'}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder={offerForm.type === 'percent' ? `1 - ${maxDiscountPercent}` : '100'}
                      value={offerForm.value}
                      onChange={(e) => setOfferForm({ ...offerForm, value: e.target.value })}
                    />
                  </label>
                </div>

                {offerForm.scope === 'item' ? (
                  <div className="form-grid">
                    <label className="field">
                      <span>Product (optional)</span>
                      <select
                        value={offerForm.productId}
                        onChange={(e) => setOfferForm({ ...offerForm, productId: e.target.value })}
                      >
                        <option value="">All Products</option>
                        {products.map((p) => (
                          <option key={p._id} value={p._id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="field">
                      <span>Minimum Quantity</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={offerForm.minQuantity}
                        onChange={(e) =>
                          setOfferForm({ ...offerForm, minQuantity: e.target.value })
                        }
                      />
                    </label>
                  </div>
                ) : (
                  <label className="field">
                    <span>Minimum Bill Amount (₹)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={offerForm.minBillAmount}
                      onChange={(e) =>
                        setOfferForm({ ...offerForm, minBillAmount: e.target.value })
                      }
                    />
                  </label>
                )}

                <div className="form-grid">
                  <label className="field">
                    <span>Valid From (optional)</span>
                    <input
                      type="date"
                      value={offerForm.validFrom}
                      onChange={(e) => setOfferForm({ ...offerForm, validFrom: e.target.value })}
                    />
                  </label>

                  <label className="field">
                    <span>Valid To (optional)</span>
                    <input
                      type="date"
                      value={offerForm.validTo}
                      onChange={(e) => setOfferForm({ ...offerForm, validTo: e.target.value })}
                    />
                  </label>
                </div>
              </div>

              {offerError && (
                <div className="alert alert-error" role="alert">
                  {offerError}
                </div>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setOfferModalOpen(false)}
                  disabled={savingOffer}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingOffer}>
                  {savingOffer ? 'Creating...' : 'Create Offer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

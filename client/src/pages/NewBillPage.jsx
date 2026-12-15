import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { useToast } from '../context/ToastContext';
import { useCurrentUser } from '../context/UserContext';
import { formatINR, formatQty, round2 } from '../utils/format';

function isOfferActiveNow(offer, now = new Date()) {
  if (!offer.active) return false;
  if (offer.validFrom && now < new Date(offer.validFrom)) return false;
  if (offer.validTo && now > new Date(offer.validTo)) return false;
  return true;
}

function estimateOfferSavings(offer, baseAmount) {
  if (!offer || baseAmount <= 0) return 0;
  return offer.type === 'percent'
    ? round2(baseAmount * (offer.value / 100))
    : round2(Math.min(offer.value, baseAmount));
}

export function NewBillPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { currentUser } = useCurrentUser();
  const searchInputRef = useRef(null);

  const [search, setSearch] = useState('');
  const [products, setProducts] = useState([]);
  const [offers, setOffers] = useState([]);
  const [gstRate, setGstRate] = useState(18);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selectedProductId, setSelectedProductId] = useState('');
  const [qtyInput, setQtyInput] = useState('1');
  const [selectedOfferId, setSelectedOfferId] = useState('');
  const [manualDiscountInput, setManualDiscountInput] = useState('');
  const [pickError, setPickError] = useState('');

  const [draftItems, setDraftItems] = useState([]);
  const [billOfferId, setBillOfferId] = useState('');
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const fetchCatalog = useCallback(async (queryText) => {
    setLoadError('');
    try {
      const [list, offerList] = await Promise.all([
        api.getProducts(queryText),
        api.getOffers(true),
      ]);
      setProducts(list);
      setOffers(offerList);
    } catch (err) {
      setLoadError(err.message || 'Failed to load products');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    searchInputRef.current?.focus();
    api
      .getHealth()
      .then((h) => {
        if (Number.isFinite(Number(h?.gstRate))) setGstRate(Number(h.gstRate));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchCatalog(search);
    }, 120);
    return () => clearTimeout(timer);
  }, [search, fetchCatalog]);

  const selectedProduct = useMemo(
    () => products.find((p) => p._id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const alreadyInBillQty = useMemo(() => {
    if (!selectedProduct) return 0;
    const found = draftItems.find((item) => item.productId === selectedProduct._id);
    return found ? found.quantity : 0;
  }, [draftItems, selectedProduct]);

  const currentQtyNum = useMemo(() => {
    const n = Number(String(qtyInput).trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [qtyInput]);

  // Item offers valid for the selected product + quantity
  const validItemOffers = useMemo(() => {
    if (!selectedProduct || currentQtyNum <= 0) return [];
    const now = new Date();
    return offers.filter((offer) => {
      if (offer.scope !== 'item' || !isOfferActiveNow(offer, now)) return false;
      const offerProdId = offer.productId?._id || offer.productId || null;
      if (offerProdId && String(offerProdId) !== String(selectedProduct._id)) return false;
      return currentQtyNum >= (offer.minQuantity || 0);
    });
  }, [offers, selectedProduct, currentQtyNum]);

  useEffect(() => {
    if (selectedOfferId && !validItemOffers.some((o) => o._id === selectedOfferId)) {
      setSelectedOfferId('');
    }
  }, [validItemOffers, selectedOfferId]);

  const liveLineSavedAmount = useMemo(() => {
    if (!selectedProduct || currentQtyNum <= 0) return 0;
    const lineGross = round2(selectedProduct.price * currentQtyNum);
    if (selectedOfferId) {
      const offer = validItemOffers.find((o) => o._id === selectedOfferId);
      return estimateOfferSavings(offer, lineGross);
    }
    const manualPct = Number(String(manualDiscountInput).trim());
    if (Number.isFinite(manualPct) && manualPct > 0) {
      return round2(lineGross * (Math.min(100, manualPct) / 100));
    }
    return 0;
  }, [selectedProduct, currentQtyNum, selectedOfferId, validItemOffers, manualDiscountInput]);

  function handleSelectProduct(product) {
    setSelectedProductId(product._id);
    setQtyInput('1');
    setSelectedOfferId('');
    setManualDiscountInput('');
    setPickError('');
    setSaveError('');
  }

  function handleAddLine(e) {
    e.preventDefault();
    setPickError('');
    setSaveError('');

    if (!selectedProduct) {
      return setPickError('Select a product from the list first');
    }

    const trimmed = String(qtyInput).trim();
    const qty = Number(trimmed);
    if (!trimmed || !Number.isFinite(qty) || qty <= 0) {
      return setPickError('Quantity must be greater than 0');
    }

    const manualTrimmed = String(manualDiscountInput).trim();
    const manualPct = manualTrimmed === '' ? 0 : Number(manualTrimmed);
    if (!Number.isFinite(manualPct) || manualPct < 0 || manualPct > 100) {
      return setPickError('Manual discount must be between 0 and 100%');
    }

    if (selectedOfferId && manualPct > 0) {
      return setPickError('Choose either an item offer or manual discount, not both');
    }

    const totalRequested = alreadyInBillQty + qty;
    if (totalRequested > selectedProduct.stock) {
      return setPickError(
        `Only ${formatQty(selectedProduct.stock)} ${selectedProduct.unit} of ${selectedProduct.name} available` +
          (alreadyInBillQty > 0 ? ` (${formatQty(alreadyInBillQty)} already in bill)` : '')
      );
    }

    setDraftItems((prev) => {
      const idx = prev.findIndex((line) => line.productId === selectedProduct._id);
      if (idx >= 0) {
        const next = [...prev];
        const updatedQty = round2(next[idx].quantity + qty);
        next[idx] = {
          ...next[idx],
          quantity: updatedQty,
          offerId: selectedOfferId || next[idx].offerId || null,
          manualDiscountPercent: manualPct > 0 ? manualPct : next[idx].manualDiscountPercent || 0,
        };
        return next;
      }
      return [
        ...prev,
        {
          productId: selectedProduct._id,
          name: selectedProduct.name,
          unit: selectedProduct.unit,
          price: selectedProduct.price,
          quantity: qty,
          offerId: selectedOfferId || null,
          manualDiscountPercent: manualPct,
        },
      ];
    });

    setQtyInput('1');
    setSelectedOfferId('');
    setManualDiscountInput('');
  }

  function handleRemoveLine(productId) {
    setDraftItems((prev) => prev.filter((item) => item.productId !== productId));
    setPickError('');
    setSaveError('');
  }

  const localSubtotal = useMemo(
    () => round2(draftItems.reduce((sum, item) => sum + round2(item.price * item.quantity), 0)),
    [draftItems]
  );

  // Eligible bill offers + best suggestion + next tier hint
  const billOfferAnalysis = useMemo(() => {
    const now = new Date();
    const activeBillOffers = offers.filter(
      (o) => o.scope === 'bill' && isOfferActiveNow(o, now)
    );

    const eligible = activeBillOffers
      .filter((o) => localSubtotal >= (o.minBillAmount || 0))
      .map((o) => ({
        ...o,
        estimatedSavings: estimateOfferSavings(o, localSubtotal),
      }))
      .sort((a, b) => b.estimatedSavings - a.estimatedSavings);

    const upcoming = activeBillOffers
      .filter((o) => (o.minBillAmount || 0) > localSubtotal)
      .sort((a, b) => (a.minBillAmount || 0) - (b.minBillAmount || 0));

    const bestOffer = eligible[0] || null;
    const nextTier = upcoming[0] || null;
    const amountToNextTier = nextTier ? round2(nextTier.minBillAmount - localSubtotal) : 0;

    return { eligible, bestOffer, nextTier, amountToNextTier };
  }, [offers, localSubtotal]);

  // Clear billOfferId if subtotal dropped below threshold
  useEffect(() => {
    if (
      billOfferId &&
      !billOfferAnalysis.eligible.some((o) => o._id === billOfferId) &&
      draftItems.length === 0
    ) {
      setBillOfferId('');
    }
  }, [billOfferAnalysis.eligible, billOfferId, draftItems.length]);

  // Debounced server preview
  useEffect(() => {
    if (draftItems.length === 0) {
      setPreview(null);
      setPreviewLoading(false);
      return;
    }

    let cancelled = false;
    setPreviewLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.previewBill({
          items: draftItems.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            offerId: i.offerId || undefined,
            manualDiscountPercent: i.manualDiscountPercent || undefined,
          })),
          billOfferId: billOfferId || null,
        });
        if (!cancelled) setPreview(res);
      } catch (err) {
        if (!cancelled) setPreview(null);
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draftItems, billOfferId]);

  const fallbackTotals = useMemo(() => {
    const subtotal = localSubtotal;
    const gst = round2(subtotal * (gstRate / 100));
    const grandTotal = round2(subtotal + gst);
    return {
      subtotal,
      discountTotal: 0,
      taxableAmount: subtotal,
      gst,
      grandTotal,
    };
  }, [localSubtotal, gstRate]);

  const activeTotals = preview || fallbackTotals;

  function handleOpenReview() {
    if (draftItems.length === 0 || saving) return;
    setSaveError('');
    setReviewConfirmed(false);
    setReviewOpen(true);
  }

  async function handleConfirmAndSaveBill() {
    if (!reviewConfirmed || saving) return;

    setSaving(true);
    setSaveError('');

    try {
      const createdBill = await api.createBill({
        items: draftItems.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          offerId: item.offerId || undefined,
          manualDiscountPercent: item.manualDiscountPercent || undefined,
        })),
        billOfferId: billOfferId || null,
        approval: { confirmed: true },
      });
      toast.success(`Bill #${createdBill.billNumber} saved and approved!`);
      navigate(`/bills/${createdBill._id}`, {
        state: {
          justCreated: true,
          billNumber: createdBill.billNumber,
        },
      });
    } catch (err) {
      setSaveError(err.message || 'Failed to save bill');
      toast.error(err.message || 'Failed to save bill');
      setReviewOpen(false);
      fetchCatalog(search);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>New Counter Bill</h1>
          <p className="page-subtitle">
            Search products, apply eligible offers, review profit checks, and approve the bill.
          </p>
        </div>
      </div>

      <div className="billing-grid">
        <section className="card" aria-labelledby="picker-heading">
          <h2 id="picker-heading" className="card-title">
            1. Pick Product
          </h2>

          <label className="field search-field">
            <span>Search by product name</span>
            <input
              ref={searchInputRef}
              type="search"
              placeholder="Type to filter (e.g. Cement, Pipe, Wire)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>

          {loading ? (
            <LoadingState rows={5} />
          ) : loadError ? (
            <ErrorState message={loadError} onRetry={() => fetchCatalog(search)} />
          ) : products.length === 0 ? (
            <EmptyState
              title={search.trim() ? 'No matching products' : 'No products yet, add your first one'}
              description={
                search.trim()
                  ? 'Try another search keyword.'
                  : 'Add products on the Products page before creating a bill.'
              }
            />
          ) : (
            <div className="product-picker-list" role="listbox" aria-label="Products">
              {products.map((product) => {
                const inBill = draftItems.find((i) => i.productId === product._id)?.quantity || 0;
                const remaining = Math.max(0, product.stock - inBill);
                const isSelected = selectedProductId === product._id;
                const isOut = remaining <= 0;
                const isLow = !isOut && remaining < 10;

                return (
                  <button
                    key={product._id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`picker-item ${isSelected ? 'selected' : ''} ${isOut ? 'out-of-stock' : ''}`}
                    onClick={() => handleSelectProduct(product)}
                  >
                    <div className="picker-item-main">
                      <span className="picker-name">{product.name}</span>
                      <span className="picker-price">
                        {formatINR(product.price)} / {product.unit}
                      </span>
                    </div>
                    <div className="picker-item-meta">
                      <span
                        className={`badge ${
                          isOut ? 'badge-danger' : isLow ? 'badge-warn' : 'badge-ok'
                        }`}
                      >
                        {isOut
                          ? `Out of stock (0 ${product.unit})`
                          : `${formatQty(product.stock)} ${product.unit} in stock`}
                      </span>
                      {inBill > 0 && (
                        <span className="in-bill-note">({formatQty(inBill)} in bill)</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <form className="add-line-panel" onSubmit={handleAddLine} noValidate>
            <div className="add-line-info">
              {selectedProduct ? (
                <>
                  <div className="fw-medium">{selectedProduct.name}</div>
                  <div className="muted-note">
                    Available: {formatQty(Math.max(0, selectedProduct.stock - alreadyInBillQty))}{' '}
                    {selectedProduct.unit} &middot; {formatINR(selectedProduct.price)}/{selectedProduct.unit}
                  </div>
                </>
              ) : (
                <div className="muted-note">Select a product above to enter quantity &amp; offer</div>
              )}
            </div>

            <div className="add-line-inputs-grid">
              <label className="field">
                <span>Quantity</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={qtyInput}
                  onChange={(e) => {
                    setQtyInput(e.target.value);
                    setPickError('');
                  }}
                  disabled={!selectedProduct}
                />
              </label>

              <label className="field">
                <span>Item Offer</span>
                <select
                  value={selectedOfferId}
                  onChange={(e) => {
                    setSelectedOfferId(e.target.value);
                    if (e.target.value) setManualDiscountInput('');
                  }}
                  disabled={!selectedProduct || Number(manualDiscountInput) > 0}
                >
                  <option value="">
                    {validItemOffers.length > 0 ? 'No item offer' : 'No eligible offers'}
                  </option>
                  {validItemOffers.map((offer) => (
                    <option key={offer._id} value={offer._id}>
                      {offer.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Manual Disc (%)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  value={manualDiscountInput}
                  onChange={(e) => {
                    setManualDiscountInput(e.target.value);
                    if (e.target.value.trim()) setSelectedOfferId('');
                  }}
                  disabled={!selectedProduct || Boolean(selectedOfferId)}
                />
              </label>
            </div>

            <div className="add-line-footer">
              <div className="saved-preview">
                {liveLineSavedAmount > 0 && (
                  <span className="badge badge-ok">
                    Saves {formatINR(liveLineSavedAmount)}
                  </span>
                )}
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!selectedProduct || selectedProduct.stock - alreadyInBillQty <= 0}
              >
                Add to Bill (Enter)
              </button>
            </div>
          </form>

          {pickError && (
            <div className="alert alert-error" role="alert">
              {pickError}
            </div>
          )}
        </section>

        <section className="card bill-draft-card sticky-summary" aria-labelledby="draft-heading">
          <div className="card-header-row">
            <h2 id="draft-heading" className="card-title">
              2. Current Bill
            </h2>
            <div className="header-badges">
              {activeTotals.discountTotal > 0 && (
                <span className="badge badge-ok">Offer applied</span>
              )}
              <span className="badge badge-neutral">
                {draftItems.length} {draftItems.length === 1 ? 'line' : 'lines'}
              </span>
            </div>
          </div>

          {draftItems.length === 0 ? (
            <EmptyState
              title="Bill is empty"
              description="Pick products on the left and press Enter to add them."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="num">Price</th>
                    <th className="num">Qty</th>
                    <th className="num">Disc</th>
                    <th className="num">Line Total</th>
                    <th className="actions-col">Remove</th>
                  </tr>
                </thead>
                <tbody>
                  {draftItems.map((line) => {
                    const previewLine = preview?.items?.find(
                      (p) => String(p.productId) === String(line.productId)
                    );
                    const lineDisc = previewLine?.discount ?? 0;
                    const lineNet =
                      previewLine?.lineTotal ?? round2(line.price * line.quantity);
                    return (
                      <tr key={line.productId}>
                        <td>
                          <div className="fw-medium">{line.name}</div>
                          <div className="muted-note">per {line.unit}</div>
                          {previewLine?.appliedOffer && (
                            <span className="badge badge-ok badge-xs">
                              {previewLine.appliedOffer.name}
                            </span>
                          )}
                          {previewLine?.rejectedReason && (
                            <div className="inline-error-text">{previewLine.rejectedReason}</div>
                          )}
                        </td>
                        <td className="num">{formatINR(line.price)}</td>
                        <td className="num">
                          {formatQty(line.quantity)} {line.unit}
                        </td>
                        <td className="num">
                          {lineDisc > 0 ? `-${formatINR(lineDisc)}` : '—'}
                        </td>
                        <td className="num fw-medium">{formatINR(lineNet)}</td>
                        <td className="actions-col">
                          <button
                            type="button"
                            className="btn btn-sm btn-danger-ghost"
                            onClick={() => handleRemoveLine(line.productId)}
                            disabled={saving}
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {draftItems.length > 0 && (
            <div className="bill-offer-box">
              <div className="bill-offer-header">
                <span className="fw-medium">Bill-Level Offer</span>
                {billOfferAnalysis.bestOffer &&
                  billOfferId !== billOfferAnalysis.bestOffer._id && (
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => setBillOfferId(billOfferAnalysis.bestOffer._id)}
                    >
                      Apply Suggested: {billOfferAnalysis.bestOffer.name}
                    </button>
                  )}
              </div>

              <label className="field">
                <span className="sr-only">Select Bill Offer</span>
                <select
                  value={billOfferId}
                  onChange={(e) => setBillOfferId(e.target.value)}
                >
                  <option value="">
                    {billOfferAnalysis.eligible.length > 0
                      ? 'No bill-level offer'
                      : 'No eligible bill offers yet'}
                  </option>
                  {billOfferAnalysis.eligible.map((offer) => (
                    <option key={offer._id} value={offer._id}>
                      {offer.name} — saves ~{formatINR(offer.estimatedSavings)}
                      {billOfferAnalysis.bestOffer?._id === offer._id ? ' (Suggested)' : ''}
                    </option>
                  ))}
                </select>
              </label>

              {billOfferAnalysis.nextTier && (
                <p className="tier-hint">
                  Add <strong>{formatINR(billOfferAnalysis.amountToNextTier)}</strong> more to
                  unlock <strong>{billOfferAnalysis.nextTier.name}</strong>
                </p>
              )}
            </div>
          )}

          {preview?.rejectedOffers?.length > 0 && (
            <div className="alert alert-error" role="alert">
              {preview.rejectedOffers.map((r, i) => (
                <div key={i}>
                  {r.name}: {r.reason}
                </div>
              ))}
            </div>
          )}

          {preview?.warnings?.length > 0 && (
            <div className="alert alert-warn" role="status">
              {preview.warnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          )}

          <div className="totals-box">
            <div className="total-row">
              <span>Subtotal</span>
              <span>{formatINR(activeTotals.subtotal)}</span>
            </div>
            <div className="total-row">
              <span>Discount</span>
              <span className={activeTotals.discountTotal > 0 ? 'text-success fw-medium' : ''}>
                {activeTotals.discountTotal > 0
                  ? `-${formatINR(activeTotals.discountTotal)}`
                  : formatINR(0)}
              </span>
            </div>
            <div className="total-row">
              <span>Taxable Amount</span>
              <span>{formatINR(activeTotals.taxableAmount)}</span>
            </div>
            <div className="total-row">
              <span>GST ({gstRate}%)</span>
              <span>{formatINR(activeTotals.gst)}</span>
            </div>
            <div className="total-row grand-total">
              <span>Grand Total</span>
              <span>
                {previewLoading ? '...' : formatINR(activeTotals.grandTotal)}
              </span>
            </div>
          </div>

          {saveError && (
            <div className="alert alert-error" role="alert">
              {saveError}
            </div>
          )}

          <div className="bill-submit-row">
            <button
              type="button"
              className="btn btn-primary btn-lg btn-block"
              disabled={draftItems.length === 0 || saving}
              onClick={handleOpenReview}
            >
              {saving ? 'Saving Bill...' : 'Save Bill'}
            </button>
          </div>
        </section>
      </div>

      {reviewOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-bill-title"
        >
          <div className="modal-card modal-card-wide">
            <h3 id="review-bill-title" className="modal-title">
              Review &amp; Approve Bill
            </h3>
            <p className="modal-subtitle">
              Billing User: <strong>{currentUser?.name}</strong> ({currentUser?.userId})
            </p>

            <div className="table-wrap review-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="num">Qty</th>
                    <th className="num">Price</th>
                    <th className="num">Discount</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(preview?.items || draftItems).map((line) => {
                    const disc = line.discount || 0;
                    const total =
                      line.lineTotal ?? round2((line.soldPrice ?? line.price) * line.quantity);
                    return (
                      <tr key={line.productId}>
                        <td className="fw-medium">
                          {line.name} ({line.unit})
                        </td>
                        <td className="num">{formatQty(line.quantity)}</td>
                        <td className="num">{formatINR(line.soldPrice ?? line.price)}</td>
                        <td className="num">{disc > 0 ? `-${formatINR(disc)}` : '—'}</td>
                        <td className="num fw-medium">{formatINR(total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="totals-box">
              <div className="total-row">
                <span>Subtotal</span>
                <span>{formatINR(activeTotals.subtotal)}</span>
              </div>
              <div className="total-row">
                <span>Discount</span>
                <span>
                  {activeTotals.discountTotal > 0
                    ? `-${formatINR(activeTotals.discountTotal)}`
                    : formatINR(0)}
                </span>
              </div>
              <div className="total-row">
                <span>Taxable Amount</span>
                <span>{formatINR(activeTotals.taxableAmount)}</span>
              </div>
              <div className="total-row">
                <span>GST ({gstRate}%)</span>
                <span>{formatINR(activeTotals.gst)}</span>
              </div>
              <div className="total-row grand-total">
                <span>Grand Total</span>
                <span>{formatINR(activeTotals.grandTotal)}</span>
              </div>
            </div>

            {preview?.warnings?.length > 0 && (
              <div className="alert alert-warn" role="status">
                {preview.warnings.join('; ')}
              </div>
            )}

            {preview?.errors?.length > 0 && (
              <div className="alert alert-error" role="alert">
                {preview.errors.join('; ')}
              </div>
            )}

            <label className="approval-checkbox-row">
              <input
                type="checkbox"
                checked={reviewConfirmed}
                onChange={(e) => setReviewConfirmed(e.target.checked)}
              />
              <span>
                I have reviewed the items, quantities, prices, discount and total, and I approve this
                bill.
              </span>
            </label>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setReviewOpen(false)}
                disabled={saving}
              >
                Back to Edit
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!reviewConfirmed || saving}
                onClick={handleConfirmAndSaveBill}
              >
                {saving ? 'Confirming...' : 'Confirm & Save Bill'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

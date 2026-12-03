import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Minus,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import type {
  AppVersion,
  CheckoutExecutionResponse,
  OrderRecord,
  SystemState,
} from '../types';
import { api } from '../lib/api';
import { ProductArtwork } from '../components/ProductArtwork';
import {
  formatCurrency,
  formatFullDateTime,
  formatTimestamp,
} from '../lib/format';

export interface CartEntry {
  productId: string;
  quantity: number;
}

interface ShieldMartPageProps {
  state: SystemState;
  cart: CartEntry[];
  busyAction: string | null;
  onAddToCart: (productId: string) => void;
  onUpdateCartQuantity: (productId: string, delta: number) => void;
  onRemoveFromCart: (productId: string) => void;
  onClearCart: () => void;
  onStateChange: (nextState: SystemState) => void;
}

export function ShieldMartPage({
  state,
  cart,
  busyAction,
  onAddToCart,
  onUpdateCartQuantity,
  onRemoveFromCart,
  onClearCart,
  onStateChange,
}: ShieldMartPageProps) {
  const [customerName, setCustomerName] = useState('Maya Lin');
  const [customerEmail, setCustomerEmail] = useState('maya.lin@shieldmart.example');
  const [routingMode, setRoutingMode] = useState<'auto' | AppVersion>('auto');
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [lastCheckout, setLastCheckout] = useState<CheckoutExecutionResponse | null>(null);

  const [verifyInput, setVerifyInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    found: boolean;
    verified: boolean;
    order: OrderRecord | null;
    checkedAt: string;
    message: string;
  } | null>(null);

  const cartLines = cart
    .map((entry) => {
      const product = state.products.find((p) => p.id === entry.productId);
      if (!product) return null;
      return {
        product,
        quantity: entry.quantity,
        lineTotalCents: product.priceCents * entry.quantity,
      };
    })
    .filter((line): line is NonNullable<typeof line> => line !== null);

  const subtotalCents = cartLines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  const taxCents = Math.round(subtotalCents * 0.08);
  const totalCents = subtotalCents + taxCents;

  const handleCheckout = async (e: FormEvent) => {
    e.preventDefault();
    if (cartLines.length === 0) {
      setCheckoutError('Add at least one ShieldMart item to your cart before checking out.');
      return;
    }

    setSubmitting(true);
    setCheckoutError(null);

    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `sm-${crypto.randomUUID()}`
          : `sm-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const response = await api.submitShieldMartOrder({
        items: cart.map((c) => ({ productId: c.productId, quantity: c.quantity })),
        customerName,
        customerEmail,
        targetVersion: routingMode,
        idempotencyKey,
      });
      setLastCheckout(response);
      onStateChange(response.state);
      if (response.request.success && response.order) {
        onClearCart();
        setVerifyInput(response.order.id);
      }
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Checkout request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOrder = async (orderIdToCheck?: string) => {
    const targetId = (orderIdToCheck ?? verifyInput).trim();
    if (!targetId) return;
    setVerifying(true);
    setVerifyInput(targetId);
    try {
      const res = await api.verifyShieldMartOrder(targetId);
      setVerifyResult(res);
    } catch (err) {
      setVerifyResult({
        found: false,
        verified: false,
        order: null,
        checkedAt: new Date().toISOString(),
        message: err instanceof Error ? err.message : 'Verification failed.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const recentStoreOrders = state.orders.slice(0, 8);

  return (
    <div className="space-y-6">
      {/* Editorial Storefront Header */}
      <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="text-xs font-mono tabular-nums text-[#354D36]">
              Protected Commerce Storefront · Active Router: V1 {state.traffic.stablePercent}% / V2 {state.traffic.candidatePercent}%
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold uppercase tracking-tight text-[#151A16] mt-1 leading-none">
              ShieldMart Objects
            </h1>
            <p className="text-sm text-[#151A16]/75 mt-2 max-w-2xl">
              Architectural everyday objects routed through the live DeployShield checkout engine. Complete real orders to observe Stable V1, Candidate V2 failures, automatic rollback, and server-side order verification.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-[#354D36] shrink-0">
            {state.totals.totalVerifiedOrders} verified orders · {state.products.length} curated items
          </div>
        </div>
      </section>

      {/* Catalog + Cart Split */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Product Catalog */}
        <div className="lg:col-span-7 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {state.products.map((product) => {
            const inCart = cart.find((c) => c.productId === product.id);
            return (
              <article
                key={product.id}
                className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-5 flex flex-col justify-between gap-4 hover:border-[#354D36]/35 transition-colors"
              >
                <div className="space-y-3.5">
                  <ProductArtwork
                    illustrationKey={product.illustrationKey}
                    name={product.name}
                  />
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#151A16]/60">
                      <span>{product.category}</span>
                      <span className="font-mono">{product.sku}</span>
                    </div>
                    <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16] leading-tight">
                      {product.name}
                    </h2>
                    <p className="text-xs leading-relaxed text-[#151A16]/70">
                      {product.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#354D36]/12">
                  <div>
                    <div className="font-mono text-lg font-semibold tabular-nums text-[#151A16]">
                      {formatCurrency(product.priceCents)}
                    </div>
                    <div className="text-[11px] text-[#151A16]/55 font-mono tabular-nums">
                      {product.inStock} in stock
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddToCart(product.id)}
                    className="rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] transition-colors whitespace-nowrap"
                  >
                    {inCart ? `Add Another (${inCart.quantity})` : 'Add to Cart'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {/* Cart & Live Checkout Panel */}
        <div className="lg:col-span-5 rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] p-6 space-y-5 lg:sticky lg:top-20">
          <div className="flex items-center justify-between border-b border-[#354D36]/12 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-[#354D36]" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
                Shopping Bag
              </h2>
            </div>
            {cartLines.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="text-xs text-[#151A16]/60 hover:text-[#B94B49] transition-colors"
              >
                Clear bag
              </button>
            )}
          </div>

          {cartLines.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-sm font-medium text-[#151A16]">Your bag is empty</p>
              <p className="text-xs text-[#151A16]/65">
                Add products from the ShieldMart catalog to execute a real checkout transaction through DeployShield.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#354D36]/10">
              {cartLines.map(({ product, quantity, lineTotalCents }) => (
                <li key={product.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#151A16] truncate">
                      {product.name}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-[#151A16]/65">
                      {formatCurrency(product.priceCents)} each
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="inline-flex items-center rounded-md border border-[#354D36]/20 bg-[#E5E8CE]/40">
                      <button
                        type="button"
                        onClick={() => onUpdateCartQuantity(product.id, -1)}
                        className="p-1.5 text-[#151A16] hover:bg-[#E5E8CE]"
                        aria-label={`Decrease quantity of ${product.name}`}
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="px-2 font-mono text-xs tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateCartQuantity(product.id, 1)}
                        className="p-1.5 text-[#151A16] hover:bg-[#E5E8CE]"
                        aria-label={`Increase quantity of ${product.name}`}
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="w-16 text-right font-mono text-xs font-medium tabular-nums text-[#151A16]">
                      {formatCurrency(lineTotalCents)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveFromCart(product.id)}
                      className="p-1 text-[#151A16]/45 hover:text-[#B94B49]"
                      aria-label={`Remove ${product.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {/* Totals */}
          <dl className="space-y-1.5 pt-3 border-t border-[#354D36]/12 text-xs">
            <div className="flex justify-between text-[#151A16]/70">
              <dt>Subtotal</dt>
              <dd className="font-mono tabular-nums">{formatCurrency(subtotalCents)}</dd>
            </div>
            <div className="flex justify-between text-[#151A16]/70">
              <dt>Estimated Tax (8%)</dt>
              <dd className="font-mono tabular-nums">{formatCurrency(taxCents)}</dd>
            </div>
            <div className="flex justify-between text-sm font-semibold text-[#151A16] pt-1.5 border-t border-[#354D36]/10">
              <dt>Total</dt>
              <dd className="font-mono tabular-nums">{formatCurrency(totalCents)}</dd>
            </div>
          </dl>

          {/* Checkout Form */}
          <form onSubmit={handleCheckout} className="space-y-3 pt-2 border-t border-[#354D36]/12">
            <div>
              <label htmlFor="sm-name" className="block text-xs font-medium text-[#151A16]/75 mb-1">
                Customer Name
              </label>
              <input
                id="sm-name"
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full rounded-md border border-[#354D36]/20 bg-[#E5E8CE]/30 px-3 py-2 text-sm text-[#151A16] focus:outline-none focus:ring-2 focus:ring-[#354D36]"
              />
            </div>

            <div>
              <label htmlFor="sm-email" className="block text-xs font-medium text-[#151A16]/75 mb-1">
                Receipt Email
              </label>
              <input
                id="sm-email"
                type="email"
                required
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                className="w-full rounded-md border border-[#354D36]/20 bg-[#E5E8CE]/30 px-3 py-2 text-sm text-[#151A16] focus:outline-none focus:ring-2 focus:ring-[#354D36]"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-[#151A16]/75 mb-1.5">
                Checkout Routing Mode
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-md bg-[#E5E8CE]/75 p-1">
                {(
                  [
                    { id: 'auto', label: 'Live Router' },
                    { id: 'v1', label: 'Force V1' },
                    { id: 'v2', label: 'Force V2' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRoutingMode(opt.id)}
                    className={`rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      routingMode === opt.id
                        ? 'bg-[#354D36] text-[#F5F6EC]'
                        : 'text-[#151A16]/75 hover:text-[#151A16]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {checkoutError && (
              <p className="text-xs font-medium text-[#B94B49]">{checkoutError}</p>
            )}

            <button
              type="submit"
              disabled={submitting || busyAction !== null || cartLines.length === 0}
              className="w-full rounded-md bg-[#354D36] px-4 py-2.5 text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 transition-colors"
            >
              {submitting
                ? 'Processing & Verifying Order...'
                : `Complete Order (${formatCurrency(totalCents)})`}
            </button>
          </form>

          {/* Checkout Outcome */}
          {lastCheckout && (
            <div
              className={`rounded-md border p-4 text-xs space-y-1.5 ${
                lastCheckout.request.success
                  ? 'border-[#354D36]/25 bg-[#E5E8CE]/50'
                  : 'border-[#B94B49]/40 bg-[#B94B49]/8'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    lastCheckout.request.success ? 'text-[#354D36]' : 'text-[#B94B49]'
                  }`}
                >
                  {lastCheckout.request.success ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {lastCheckout.request.success
                      ? `Order Verified on ${lastCheckout.request.version.toUpperCase()}`
                      : `Checkout Failed on ${lastCheckout.request.version.toUpperCase()}`}
                  </span>
                </span>
                <span className="font-mono tabular-nums text-[#151A16]/65">
                  {lastCheckout.request.latencyMs.toFixed(1)} ms
                </span>
              </div>

              {lastCheckout.order ? (
                <div className="font-mono text-[#151A16]/85 space-y-0.5">
                  <div>
                    Order ID: <span className="font-semibold">{lastCheckout.order.id}</span>
                  </div>
                  <div>
                    Total Charged: {formatCurrency(lastCheckout.order.totalCents)} · Verified at{' '}
                    {formatTimestamp(lastCheckout.order.verifiedAt)}
                  </div>
                </div>
              ) : (
                <p className="text-[#B94B49]">{lastCheckout.request.errorMessage}</p>
              )}

              {lastCheckout.autoRollbackTriggered && (
                <p className="font-medium text-[#B94B49] pt-1">
                  DeployShield automatically rolled back to 100% Stable V1 ({lastCheckout.triggeredIncidentId}) after confirming Stable V1 passed control verification.
                </p>
              )}
              {lastCheckout.recoveryCompleted && (
                <p className="font-medium text-[#354D36] pt-1">
                  This order completed the final consecutive Stable V1 transaction and verified full recovery.
                </p>
              )}
              {lastCheckout.idempotentReplay && (
                <p className="font-mono text-[11px] text-[#354D36] pt-1">
                  Idempotent replay: returned original verified transaction without charging twice.
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Order Verification Ledger */}
      <section className="rounded-lg border border-[#354D36]/15 bg-[#F5F6EC] overflow-hidden">
        <div className="px-6 py-5 border-b border-[#354D36]/12 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-tight text-[#151A16]">
              Order Verification Ledger
            </h2>
            <p className="text-xs text-[#151A16]/65 mt-0.5">
              Verify any ShieldMart order ID directly against the server-side integrity engine.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleVerifyOrder();
            }}
            className="flex items-center gap-2"
          >
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#151A16]/45"
                aria-hidden="true"
              />
              <input
                type="text"
                value={verifyInput}
                onChange={(e) => setVerifyInput(e.target.value)}
                placeholder="Enter ORD-V1-..."
                aria-label="Order ID to verify"
                className="w-48 sm:w-56 rounded-md border border-[#354D36]/25 bg-[#E5E8CE]/35 pl-8 pr-3 py-2 text-xs font-mono text-[#151A16] placeholder:text-[#151A16]/45 focus:outline-none focus:ring-2 focus:ring-[#354D36]"
              />
            </div>
            <button
              type="submit"
              disabled={verifying || !verifyInput.trim()}
              className="rounded-md bg-[#354D36] px-3.5 py-2 text-xs font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 whitespace-nowrap"
            >
              {verifying ? 'Checking...' : 'Verify Order'}
            </button>
          </form>
        </div>

        {verifyResult && (
          <div
            className={`px-6 py-4 border-b border-[#354D36]/12 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
              verifyResult.verified ? 'bg-[#E5E8CE]/45' : 'bg-[#B94B49]/8'
            }`}
          >
            <div className="flex items-center gap-2">
              {verifyResult.verified ? (
                <ShieldCheck className="h-4 w-4 text-[#354D36] shrink-0" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-[#B94B49] shrink-0" aria-hidden="true" />
              )}
              <span
                className={
                  verifyResult.verified
                    ? 'text-[#151A16] font-medium'
                    : 'text-[#B94B49] font-medium'
                }
              >
                {verifyResult.message}
              </span>
            </div>
            <span className="font-mono tabular-nums text-[#151A16]/60 shrink-0">
              Checked {formatTimestamp(verifyResult.checkedAt)}
            </span>
          </div>
        )}

        {recentStoreOrders.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-[#151A16]/65">
            No verified orders recorded yet. Add an item above and complete checkout to verify your first ShieldMart order.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#354D36]/12 bg-[#E5E8CE]/45 text-xs text-[#151A16]/70">
                  <th className="py-2.5 px-6 font-medium">Order ID</th>
                  <th className="py-2.5 px-4 font-medium">Created</th>
                  <th className="py-2.5 px-4 font-medium">Customer</th>
                  <th className="py-2.5 px-4 font-medium">Version</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total</th>
                  <th className="py-2.5 px-6 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#354D36]/10">
                {recentStoreOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-[#E5E8CE]/25 transition-colors">
                    <td className="py-2.5 px-6 font-mono text-xs font-medium text-[#151A16] whitespace-nowrap">
                      {order.id}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-[#151A16]/70 whitespace-nowrap">
                      {formatFullDateTime(order.createdAt)}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#151A16] whitespace-nowrap">
                      {order.customerName}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-[#354D36] font-medium whitespace-nowrap">
                      {order.servedByVersion.toUpperCase()} · Verified
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-[#151A16] whitespace-nowrap">
                      {formatCurrency(order.totalCents)}
                    </td>
                    <td className="py-2.5 px-6 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleVerifyOrder(order.id)}
                        className="text-xs font-medium text-[#354D36] hover:underline"
                      >
                        Re-verify
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

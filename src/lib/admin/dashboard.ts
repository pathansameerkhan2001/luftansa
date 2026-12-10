import "server-only";

import { AuditService } from "../db/audit";
import { getDataServices } from "../db/client";
import { listAllProductsWithVariants } from "../db/products-service";
import type { Repository } from "../db/repository";
import { OrdersService } from "../orders/orders-service";
import { ORDER_STATUSES, type OrderChannel, type OrderItem, type OrderStatus, type PaymentStatus } from "../orders/schemas";
import { getSystemStatus, type ServiceConnectivityState, type SystemStatus } from "./system-status";

export const DASHBOARD_LOW_STOCK_THRESHOLD = 5;
const RECENT_ORDERS_LIMIT = 6;
const RECENT_ACTIVITY_LIMIT = 10;
const MAX_GSI1_RECONCILE_PAGES = 10;

export interface DashboardLowStockItem {
  id: string;
  name: string;
  minStock: number;
}

export interface DashboardProductMetrics {
  available: boolean;
  error?: string;
  totalProducts: number | null;
  activeProducts: number | null;
  inactiveProducts: number | null;
  lowStockProducts: number | null;
  outOfStockProducts: number | null;
  trackedStockProducts: number | null;
  lowStockThreshold: number;
  lowStockItems: DashboardLowStockItem[];
}

export interface DashboardOrderMetrics {
  available: boolean;
  error?: string;
  totalOrders: number | null;
  /** Online orders awaiting payment + WhatsApp enquiries awaiting confirmation. */
  pendingOrders: number | null;
  /** Confirmed (paid online, or WhatsApp confirmed by an admin), awaiting fulfilment. */
  confirmedOrders: number | null;
  processingOrders: number | null;
  deliveredOrders: number | null;
  cancelledOrders: number | null;
  failedPaymentOrders: number | null;
  byStatus: Record<OrderStatus, number> | null;
  countsSource: "gsi2" | "gsi1_reconciled" | "partial_gsi1" | "unavailable";
  legacyUnindexedOrders: number;
}

export interface DashboardCustomerMetrics {
  available: boolean;
  error?: string;
  /** Unique customers (one per mobile number). */
  totalCustomers: number | null;
  /** Customer records (Admin → Customers). */
  customerProfiles: number | null;
  /** Customers known only from orders placed before customer records existed (no record yet; counted once). */
  fromEarlierOrders: number;
  /**
   * profiles: every order has a customer record, so the records are the full count.
   * profiles_and_orders: records + earlier orders' customers, deduplicated by mobile number.
   * profiles_partial: too many earlier orders to read now; records only (may be low).
   */
  source: "profiles" | "profiles_and_orders" | "profiles_partial" | "unavailable";
}

export interface DashboardRecentOrder {
  id: string;
  channel: OrderChannel;
  customerName: string;
  customerPhone: string;
  createdAt: string;
  totalPaise: number;
  itemCount: number;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
}

export interface DashboardActivityItem {
  id: string;
  action: string;
  targetType: string;
  targetId?: string;
  actorEmail: string;
  summary: string;
  createdAt: string;
}

export interface DashboardServiceStatus {
  id: "deployment" | "cognito" | "database" | "storage" | "payments" | "credentials";
  label: string;
  state: ServiceConnectivityState;
  stateLabel: string;
  detail: string;
}

export interface AdminDashboardData {
  generatedAt: string;
  databaseConfigured: boolean;
  databaseReachable: boolean;
  products: DashboardProductMetrics;
  orders: DashboardOrderMetrics;
  customers: DashboardCustomerMetrics;
  recentOrders: {
    available: boolean;
    error?: string;
    items: DashboardRecentOrder[];
  };
  recentActivity: {
    available: boolean;
    error?: string;
    items: DashboardActivityItem[];
  };
  services: DashboardServiceStatus[];
  systemStatus: SystemStatus;
}

const STATE_LABEL: Record<ServiceConnectivityState, string> = {
  operational: "Operational",
  connected: "Connected",
  configuration_pending: "Configuration pending",
  unavailable: "Unavailable",
};

function emptyStatusRecord(): Record<OrderStatus, number> {
  return Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>;
}

function summarizeOrder(o: OrderItem): DashboardRecentOrder {
  return {
    id: o.id,
    channel: o.channel,
    customerName: o.customer.name,
    customerPhone: o.customer.phone,
    createdAt: o.createdAt,
    totalPaise: o.totalPaise,
    itemCount: o.items.reduce((sum, line) => sum + line.quantity, 0),
    orderStatus: o.orderStatus,
    paymentStatus: o.paymentStatus,
  };
}

function summarizeProductMetrics(entries: Awaited<ReturnType<typeof listAllProductsWithVariants>>): DashboardProductMetrics {
  let activeProducts = 0;
  let inactiveProducts = 0;
  let lowStockProducts = 0;
  let outOfStockProducts = 0;
  let trackedStockProducts = 0;
  const lowStockItems: DashboardLowStockItem[] = [];

  for (const { product, variants } of entries) {
    if (product.status === "ACTIVE") activeProducts++;
    else inactiveProducts++;

    const activeVariants = variants.filter((v) => v.status === "ACTIVE");
    const trackedStocks = activeVariants
      .map((v) => v.stockQuantity)
      .filter((qty): qty is number => qty !== undefined);

    if (trackedStocks.length > 0) trackedStockProducts++;
    if (trackedStocks.length === 0) continue;

    const minStock = Math.min(...trackedStocks);
    if (minStock === 0) outOfStockProducts++;
    if (minStock <= DASHBOARD_LOW_STOCK_THRESHOLD) {
      lowStockProducts++;
      lowStockItems.push({ id: product.id, name: product.name, minStock });
    }
  }

  lowStockItems.sort((a, b) => a.minStock - b.minStock || a.name.localeCompare(b.name));

  return {
    available: true,
    totalProducts: entries.length,
    activeProducts,
    inactiveProducts,
    lowStockProducts,
    outOfStockProducts,
    trackedStockProducts,
    lowStockThreshold: DASHBOARD_LOW_STOCK_THRESHOLD,
    lowStockItems: lowStockItems.slice(0, 6),
  };
}

async function loadOrderSlice(ordersService: OrdersService): Promise<{
  metrics: DashboardOrderMetrics;
  recentOrders: DashboardRecentOrder[];
  /** Customer IDs of every order, when all orders were read (earlier orders without the status index exist); else null. */
  orderCustomerIds: Set<string> | null;
}> {
  const [totalOrders, gsi2Counts, firstPage] = await Promise.all([
    ordersService.countAll(),
    ordersService.countByStatus(),
    ordersService.listRecent({ limit: 100 }),
  ]);

  const recentOrders = firstPage.items.slice(0, RECENT_ORDERS_LIMIT).map(summarizeOrder);
  const gsi2Sum = Object.values(gsi2Counts).reduce((a, b) => a + b, 0);
  const legacyUnindexedOrders = Math.max(0, totalOrders - gsi2Sum);

  let byStatus = gsi2Counts;
  let countsSource: DashboardOrderMetrics["countsSource"] = "gsi2";
  let orderCustomerIds: Set<string> | null = null;

  // Pre-backfill orders lack GSI2PK; reconcile via GSI1 ORDERS pages (zero table scans) so counts match every order.
  if (gsi2Sum < totalOrders) {
    const tallied = emptyStatusRecord();
    const ids = new Set<string>();
    const tally = (items: OrderItem[]) => {
      for (const o of items) {
        tallied[o.orderStatus]++;
        ids.add(o.customerId);
      }
    };
    tally(firstPage.items);
    let cursor = firstPage.cursor;
    for (let page = 1; page < MAX_GSI1_RECONCILE_PAGES && cursor; page++) {
      const next = await ordersService.listRecent({ limit: 100, cursor });
      tally(next.items);
      cursor = next.cursor;
    }
    byStatus = tallied;
    countsSource = cursor ? "partial_gsi1" : "gsi1_reconciled";
    orderCustomerIds = cursor ? null : ids;
  }

  return {
    metrics: {
      available: true,
      totalOrders,
      pendingOrders: byStatus.PENDING_PAYMENT + byStatus.WHATSAPP_ENQUIRY,
      confirmedOrders: byStatus.CONFIRMED,
      processingOrders: byStatus.PROCESSING,
      deliveredOrders: byStatus.DELIVERED,
      cancelledOrders: byStatus.CANCELLED,
      failedPaymentOrders: byStatus.PAYMENT_FAILED,
      byStatus,
      countsSource,
      legacyUnindexedOrders,
    },
    recentOrders,
    orderCustomerIds,
  };
}

const MAX_CUSTOMER_PAGES = 50;

/** Every customer record's ID (Admin → Customers list, GSI1 CUSTOMERS; no scan). */
async function listCustomerIds(ordersService: OrdersService): Promise<Set<string>> {
  const ids = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < MAX_CUSTOMER_PAGES; page++) {
    const res = await ordersService.listCustomers({ limit: 100, cursor });
    for (const c of res.items) ids.add(c.id);
    cursor = res.cursor;
    if (!cursor) return ids;
  }
  throw new Error("Too many customer records to list");
}

/**
 * Unique customers. New orders always create or update the customer's record
 * (one per mobile number), so when every order is in the status index the
 * records are the count (a COUNT query). Orders placed before that have no
 * record until the one-off backfill runs; their customers are then added from
 * the orders themselves, deduplicated by the same mobile-number ID.
 */
async function loadCustomerMetrics(
  repo: Repository,
  ordersService: OrdersService,
  orderSlice: PromiseSettledResult<Awaited<ReturnType<typeof loadOrderSlice>>>,
): Promise<DashboardCustomerMetrics> {
  const profileCount = () => repo.countIndex("GSI1", "GSI1PK", "CUSTOMERS", { sortKeyName: "GSI1SK", sortKeyPrefix: "LAST_ORDER#" });
  if (orderSlice.status === "rejected" || orderSlice.value.metrics.countsSource === "gsi2") {
    const n = await profileCount();
    return { available: true, totalCustomers: n, customerProfiles: n, fromEarlierOrders: 0, source: "profiles" };
  }
  const fromOrders = orderSlice.value.orderCustomerIds;
  if (!fromOrders) {
    const n = await profileCount();
    return { available: true, totalCustomers: n, customerProfiles: n, fromEarlierOrders: 0, source: "profiles_partial" };
  }
  const profiles = await listCustomerIds(ordersService);
  let fromEarlierOrders = 0;
  for (const id of fromOrders) if (!profiles.has(id)) fromEarlierOrders++;
  return {
    available: true,
    totalCustomers: profiles.size + fromEarlierOrders,
    customerProfiles: profiles.size,
    fromEarlierOrders,
    source: fromEarlierOrders > 0 ? "profiles_and_orders" : "profiles",
  };
}

const unavailableCustomers = (error: string): DashboardCustomerMetrics => ({
  available: false,
  error,
  totalCustomers: null,
  customerProfiles: null,
  fromEarlierOrders: 0,
  source: "unavailable",
});

function buildServiceStatuses(
  status: SystemStatus,
  dbReachable: boolean,
  localMediaDir: string | undefined,
): DashboardServiceStatus[] {
  const row = (
    id: DashboardServiceStatus["id"],
    label: string,
    state: ServiceConnectivityState,
    detail: string,
  ): DashboardServiceStatus => ({
    id,
    label,
    state,
    stateLabel: STATE_LABEL[state],
    detail,
  });

  const deploymentOk = status.deployment !== "preview" || status.isolationProblems.length === 0;
  const deploymentRow = row(
    "deployment",
    "Deployment environment",
    deploymentOk ? "operational" : "configuration_pending",
    status.deployment === "production"
      ? "Production deployment active."
      : status.deployment === "local"
        ? "Local environment: isolated local database and media directory."
        : status.isolationProblems.length === 0
          ? "Preview deployment: isolated Preview database and media."
          : `Preview isolation incomplete: ${status.isolationProblems.join(". ")}.`,
  );

  const cognitoRow = row(
    "cognito",
    "Administrator authentication",
    "operational",
    status.deployment === "local"
      ? "Local mock identity provider verified on every admin request."
      : "Amazon Cognito session verified on every admin request.",
  );

  const dbRow = !status.database.configured
    ? row(
        "database",
        "Database (DynamoDB)",
        status.deployment === "preview" && status.isolationProblems.length > 0 ? "unavailable" : "configuration_pending",
        status.deployment === "local"
          ? "Database not active. Set DYNAMODB_ENDPOINT to run DynamoDB Local (npm run local:db)."
          : "Not configured. Set DYNAMODB_TABLE and DYNAMODB_REGION.",
      )
    : dbReachable
      ? row(
          "database",
          "Database (DynamoDB)",
          "operational",
          `Table ${status.database.table} (${status.database.region}) is serving products, orders, customers, CMS content, media metadata and audit logs.`,
        )
      : row(
          "database",
          "Database (DynamoDB)",
          "unavailable",
          `Configured for ${status.database.table} (${status.database.region}), but live queries failed. Check connectivity or credentials.`,
        );

  // Locally the app always uses the local media folder (S3 is never used outside Vercel), even if .env.local names a bucket.
  const storageRow =
    status.deployment === "local" && localMediaDir
      ? row("storage", "Media storage (Local)", "operational", "Local media folder configured and served through /media/.")
      : status.storage.configured
        ? row(
            "storage",
            "Media storage (S3)",
            "operational",
            `Private S3 bucket ${status.storage.bucket}${status.storage.cdn ? " via CDN" : ""} serving images through /media/.`,
          )
        : row("storage", "Media storage (S3)", "configuration_pending", "Set AWS_S3_BUCKET and AWS_REGION (or LOCAL_MEDIA_DIR locally).");

  const p = status.payments;
  const paymentsRow = p.configured
    ? row(
        "payments",
        "Online payments (Razorpay)",
        p.webhookSecretSet ? "operational" : "connected",
        `${p.mode === "live" ? "Live Mode" : "Test Mode"} (${p.keyIdHint})${
          p.webhookSecretSet
            ? " with webhook signature verification enabled."
            : " active via checkout verification (webhook secret not set)."
        }`,
      )
    : row(
        "payments",
        "Online payments (Razorpay)",
        "configuration_pending",
        `${p.problem ?? "Razorpay credentials not set."} WhatsApp ordering remains active.`,
      );

  const credsRow =
    status.deployment === "local"
      ? row("credentials", "AWS credentials", "operational", "Local emulator dummy credentials (production AWS blocked).")
      : row(
          "credentials",
          "AWS credentials",
          status.credentials.mode === "vercel-oidc" ? "operational" : status.credentials.usesLongLivedKeys ? "configuration_pending" : "connected",
          status.credentials.mode === "vercel-oidc"
            ? "Short-lived credentials via Vercel OIDC role."
            : status.credentials.usesLongLivedKeys
              ? "Using IAM access keys via default chain. Vercel OIDC role migration optional."
              : "AWS SDK default credential chain.",
        );

  return [deploymentRow, cognitoRow, dbRow, storageRow, paymentsRow, credsRow];
}

const unavailableProducts = (error: string): DashboardProductMetrics => ({
  available: false,
  error,
  totalProducts: null,
  activeProducts: null,
  inactiveProducts: null,
  lowStockProducts: null,
  outOfStockProducts: null,
  trackedStockProducts: null,
  lowStockThreshold: DASHBOARD_LOW_STOCK_THRESHOLD,
  lowStockItems: [],
});

const unavailableOrders = (error: string): DashboardOrderMetrics => ({
  available: false,
  error,
  totalOrders: null,
  pendingOrders: null,
  confirmedOrders: null,
  processingOrders: null,
  deliveredOrders: null,
  cancelledOrders: null,
  failedPaymentOrders: null,
  byStatus: null,
  countsSource: "unavailable",
  legacyUnindexedOrders: 0,
});

/**
 * Loads live dashboard metrics, recent orders, audit activity and system
 * status using an injected Repository (zero table scans; testable without AWS).
 */
export async function loadDashboardFromRepo(
  repo: Repository | null,
  systemStatus: SystemStatus,
  localMediaDir: string | undefined = process.env.LOCAL_MEDIA_DIR?.trim(),
): Promise<AdminDashboardData> {
  const generatedAt = new Date().toISOString();

  if (!repo) {
    const reason = "Store database is not configured in this environment.";
    return {
      generatedAt,
      databaseConfigured: false,
      databaseReachable: false,
      products: unavailableProducts(reason),
      orders: unavailableOrders(reason),
      customers: unavailableCustomers(reason),
      recentOrders: { available: false, error: reason, items: [] },
      recentActivity: { available: false, error: reason, items: [] },
      services: buildServiceStatuses(systemStatus, false, localMediaDir),
      systemStatus,
    };
  }

  const ordersService = new OrdersService(repo);
  const auditService = new AuditService(repo);

  const ordersPromise = loadOrderSlice(ordersService);
  const [productsRes, ordersRes, customersRes, activityRes] = await Promise.allSettled([
    listAllProductsWithVariants(repo),
    ordersPromise,
    // Needs the order slice (customers of earlier orders); runs alongside products and activity.
    Promise.allSettled([ordersPromise]).then(([slice]) => loadCustomerMetrics(repo, ordersService, slice)),
    auditService.recent(RECENT_ACTIVITY_LIMIT),
  ]);

  const dbReachable = [productsRes, ordersRes, customersRes, activityRes].some((r) => r.status === "fulfilled");

  const products: DashboardProductMetrics =
    productsRes.status === "fulfilled"
      ? summarizeProductMetrics(productsRes.value)
      : unavailableProducts("Could not load product metrics.");

  const orders: DashboardOrderMetrics =
    ordersRes.status === "fulfilled" ? ordersRes.value.metrics : unavailableOrders("Could not load order metrics.");

  const recentOrders =
    ordersRes.status === "fulfilled"
      ? { available: true, items: ordersRes.value.recentOrders }
      : { available: false, error: "Recent orders could not be loaded.", items: [] };

  const customers: DashboardCustomerMetrics =
    customersRes.status === "fulfilled"
      ? customersRes.value
      : unavailableCustomers("Could not load customer count.");

  const recentActivity =
    activityRes.status === "fulfilled"
      ? {
          available: true,
          items: activityRes.value.map((a) => ({
            id: `${a.pk}#${a.sk}`,
            action: a.action,
            targetType: a.targetType,
            targetId: a.targetId,
            actorEmail: a.actorEmail,
            summary: a.summary,
            createdAt: a.createdAt,
          })),
        }
      : { available: false, error: "Recent audit activity could not be loaded.", items: [] };

  return {
    generatedAt,
    databaseConfigured: true,
    databaseReachable: dbReachable,
    products,
    orders,
    customers,
    recentOrders,
    recentActivity,
    services: buildServiceStatuses(systemStatus, dbReachable, localMediaDir),
    systemStatus,
  };
}

/** Server entry point used by the Admin Dashboard page and GET /api/admin/dashboard. */
export async function getAdminDashboardData(): Promise<AdminDashboardData> {
  const status = getSystemStatus();
  const dataServices = getDataServices();
  return loadDashboardFromRepo(dataServices?.repo ?? null, status);
}

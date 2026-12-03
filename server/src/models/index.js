import crypto from 'node:crypto';
import mongoose from 'mongoose';
const { Schema } = mongoose;
const oid = (ref, extra = {}) => ({ type: Schema.Types.ObjectId, ref, ...extra });
const money = { type: Number, min: 0, validate: Number.isInteger };
const opts = { timestamps: true };
// one chosen product option, e.g. { name: 'Kích cỡ', value: 'L' } (TuTin picks sizes from the buyer's measurements)
const variantPair = new Schema({ name: { type: String, maxlength: 60 }, value: { type: String, maxlength: 80 } }, { _id: false });

export const User = mongoose.model('User', new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  name: { type: String, required: true, trim: true },
  role: { type: String, enum: ['buyer', 'seller', 'admin'], default: 'buyer' },
  sellerId: oid('Seller'),
  budget: { monthlyVnd: { type: Number, min: 0, default: 0 }, notes: { type: String, default: '', maxlength: 500 } },
  preferences: { preferVerifiedSellers: { type: Boolean, default: true } },
  isSynthetic: { type: Boolean, default: false },
  returnsRestricted: { type: Boolean, default: false }, // set by an admin (Trust & Safety): new return requests are blocked
}, opts));

export const Category = mongoose.model('Category', new Schema({
  slug: { type: String, unique: true, required: true },
  name: { type: String, required: true },
  icon: String,
  description: String,
  order: { type: Number, default: 0 },
}));

export const Product = mongoose.model('Product', new Schema({
  sku: { type: String, unique: true, required: true },
  name: { type: String, required: true },
  brand: String,
  model: String,
  categorySlug: { type: String, index: true },
  description: String,
  specifications: { type: Schema.Types.Mixed, default: {} },
  unverifiedSpecs: [String],
  imageUrl: String,
  imageCredit: String,
  imageSource: String,
  imageLicense: String,
  officialProductUrl: String,
  warrantyMonths: { type: Number, min: 0, default: 0 },
  optionGroups: [new Schema({ name: String, values: [String] }, { _id: false })], // buyer-selectable options (size/colour); empty = none
  searchNorm: { type: String, index: true },
  isSynthetic: { type: Boolean, default: true },
  dataSource: String,
  sourceLicense: String,
  lastVerifiedAt: Date,
}, opts));

export const Seller = mongoose.model('Seller', new Schema({
  code: { type: String, unique: true, required: true },
  displayName: { type: String, required: true },
  description: String,
  sellerType: { type: String, enum: ['OFFICIAL_STORE', 'MALL', 'SMALL_SHOP', 'INDIVIDUAL'], default: 'SMALL_SHOP' },
  verificationStatus: { type: String, enum: ['VERIFIED', 'PENDING', 'UNVERIFIED'], default: 'UNVERIFIED' },
  joinedAt: { type: Date, required: true },
  completedOrderCount: { ...money, default: 0 },
  cancelRate: { type: Number, min: 0, max: 1, default: 0 },
  refundRate: { type: Number, min: 0, max: 1, default: 0 },
  complaintRate: { type: Number, min: 0, max: 1, default: 0 },
  responseRate: { type: Number, min: 0, max: 1, default: 0 },
  isSynthetic: { type: Boolean, default: true },
  demoAnchorAt: Date, // demo shop only: the "today" its synthetic history was generated for (dates are slid forward to stay fresh)
  // Trust & Safety: account status + identity fingerprints (SHA-256 of normalised phone / bank account / business address — never the raw value)
  status: { type: String, enum: ['ACTIVE', 'SUSPENDED', 'BANNED'], default: 'ACTIVE', index: true },
  kyc: { phoneHash: String, bankAccountHash: String, addressHash: String },
  payoutHold: { type: Boolean, default: false },
  payoutHoldReason: String,
}, opts));

export const Listing = mongoose.model('Listing', new Schema({
  code: { type: String, unique: true, required: true },
  productId: oid('Product', { required: true, index: true }),
  sellerId: oid('Seller', { required: true, index: true }),
  listingTitle: String,
  listedAt: Date,
  soldCount: { type: Number, min: 0, default: 0 },
  claimedSpecs: { type: Schema.Types.Mixed, default: {} },
  sellerNote: { type: String, default: '' }, // UNTRUSTED free text
  description: { type: String, default: '', maxlength: 3000 }, // seller-written description (UNTRUSTED for buyers/LLM)
  priceVnd: { ...money, required: true },
  costPriceVnd: { ...money }, // seller-private unit cost (used for restock capital / margin)
  leadTimeDays: { type: Number, min: 1, max: 90, default: 7 }, // supplier lead time used by the restock forecast
  originalPriceVnd: { ...money },
  stockQuantity: { type: Number, min: 0, default: 0, validate: Number.isInteger },
  condition: { type: String, enum: ['NEW', 'LIKE_NEW', 'REFURBISHED'], default: 'NEW' },
  shippingFeeVnd: { ...money, default: 0 },
  returnPolicy: { type: String, default: 'Đổi trả trong 7 ngày nếu lỗi nhà sản xuất' },
  status: { type: String, enum: ['ACTIVE', 'PAUSED', 'REMOVED'], default: 'ACTIVE', index: true },
  isSynthetic: { type: Boolean, default: true },
  scenarioLabel: String,
}, opts));

export const Review = mongoose.model('Review', new Schema({
  code: { type: String, unique: true, required: true },
  productId: oid('Product', { required: true, index: true }),
  sellerId: oid('Seller', { index: true }),
  listingId: oid('Listing'),
  authorAlias: String,
  rating: { type: Number, min: 1, max: 5, required: true },
  text: { type: String, default: '' }, // UNTRUSTED
  reviewDate: { type: Date, index: true },
  verifiedPurchase: { type: Boolean, default: false },
  helpfulCount: { type: Number, default: 0 },
  sellerReply: { text: { type: String, maxlength: 1000 }, repliedAt: Date },
  isSynthetic: { type: Boolean, default: true },
  scenarioLabel: String,
}));

export const PriceSnapshot = mongoose.model('PriceSnapshot', new Schema({
  productId: oid('Product', { index: true }),
  listingId: oid('Listing', { index: true }),
  sellerId: oid('Seller'),
  priceVnd: money,
  observedAt: Date,
  sourceType: { type: String, enum: ['INTERNAL_DEMO', 'OFFICIAL_SOURCE', 'AUTHORIZED_IMPORT'], default: 'INTERNAL_DEMO' },
  sourceReference: String,
}));

export const SellerRiskEvent = mongoose.model('SellerRiskEvent', new Schema({
  code: { type: String, unique: true, required: true },
  sellerId: oid('Seller', { required: true, index: true }),
  eventType: String,
  severity: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
  eventDate: Date,
  description: String,
  evidenceReference: String,
  isSynthetic: { type: Boolean, default: true },
}));

export const Policy = mongoose.model('Policy', new Schema({
  slug: { type: String, unique: true }, title: String, body: String, topic: String, searchNorm: String, isSynthetic: { type: Boolean, default: true },
}));

export const EvidenceSource = mongoose.model('EvidenceSource', new Schema({
  sourceId: { type: String, unique: true }, sourceUrl: String, sourceName: String, retrievedAt: Date,
  dataType: String, licenseOrPermission: String, usageNotes: String, contentHash: String,
}));

const cartItem = new Schema({ listingId: oid('Listing', { required: true }), quantity: { type: Number, min: 1, max: 20, default: 1, validate: Number.isInteger }, variant: { type: [variantPair], default: undefined } }, { _id: true });
export const Cart = mongoose.model('Cart', new Schema({ userId: oid('User', { unique: true, required: true }), items: [cartItem] }, opts));

const orderItem = new Schema({
  listingId: oid('Listing'), productId: oid('Product'), sellerId: oid('Seller'),
  nameSnapshot: String, sellerNameSnapshot: String,
  priceSnapshot: { ...money, required: true }, shippingFeeSnapshot: { ...money, default: 0 },
  quantity: { type: Number, min: 1, validate: Number.isInteger, required: true },
  returnedQty: { type: Number, min: 0, default: 0 },
  variantSnapshot: { type: [variantPair], default: undefined },
}, { _id: true });
const orderSchema = new Schema({
  code: { type: String, unique: true, required: true },
  userId: oid('User', { index: true }),
  buyerAlias: String,
  items: [orderItem],
  subtotalVnd: money, shippingTotalVnd: money, totalVnd: money,
  status: { type: String, enum: ['PENDING_PAYMENT', 'PAID', 'PAYMENT_FAILED', 'CANCELLED', 'COMPLETED', 'REFUNDED'], default: 'PENDING_PAYMENT', index: true },
  idempotencyKey: String,
  shippingAddress: { fullName: String, phone: String, line: String },
  stockReserved: { type: Boolean, default: false },
  isSynthetic: { type: Boolean, default: false },
  placedAt: Date,
}, opts);
orderSchema.index({ 'items.sellerId': 1, placedAt: -1 });
orderSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });
export const Order = mongoose.model('Order', orderSchema);

const returnSchema = new Schema({
  code: { type: String, unique: true, required: true },
  userId: oid('User', { required: true, index: true }),
  orderId: oid('Order', { required: true, index: true }),
  orderItemId: { type: Schema.Types.ObjectId, required: true },
  listingId: oid('Listing'), productId: oid('Product'), sellerId: oid('Seller'),
  nameSnapshot: String, sellerNameSnapshot: String,
  unitPriceVnd: money, quantity: { type: Number, min: 1, validate: Number.isInteger },
  reasonCode: { type: String, enum: ['WRONG_ITEM', 'DEFECTIVE', 'DAMAGED', 'MISSING_ITEM', 'NOT_AS_DESCRIBED', 'SUSPECTED_FAKE', 'CHANGED_MIND'], required: true },
  reasonDetail: { type: String, default: '', maxlength: 1000 }, // detailed description for the seller, written/confirmed by the buyer
  evidence: [{ assetId: { type: Schema.Types.ObjectId, ref: 'MediaAsset' }, url: String, sha256: String, _id: false }], // photos of the received item (MediaAsset)
  refundAmountVnd: money, shippingRefundVnd: { ...money, default: 0 },
  returnShippingBy: { type: String, enum: ['SELLER', 'BUYER'] },
  status: { type: String, enum: ['PENDING_SELLER', 'APPROVED', 'IN_TRANSIT', 'REFUNDED', 'REJECTED', 'CANCELLED'], default: 'PENDING_SELLER', index: true },
  active: { type: Boolean, default: true },
  pickupCode: String,
  idempotencyKey: String,
  requestedVia: { type: String, enum: ['UI', 'AI_ASSISTANT'], default: 'UI' },
  timeline: [{ status: String, note: String, actor: String, at: { type: Date, default: Date.now }, _id: false }],
  refundedAt: Date,
}, opts);
returnSchema.index({ orderItemId: 1 }, { unique: true, partialFilterExpression: { active: true } }); // ONE active request per order item, enforced by the database
returnSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });
export const ReturnRequest = mongoose.model('ReturnRequest', returnSchema);

export const PaymentSession = mongoose.model('PaymentSession', new Schema({
  orderId: oid('Order', { required: true, index: true }),
  userId: oid('User'),
  provider: { type: String, default: 'mock' },
  providerRef: { type: String, unique: true, required: true },
  idempotencyKey: { type: String, unique: true, required: true },
  amountVnd: money,
  status: { type: String, enum: ['CREATED', 'SUCCEEDED', 'FAILED'], default: 'CREATED' },
  demoCode: String,
  finalizedAt: Date,
}, opts));

export const AiConversation = mongoose.model('AiConversation', new Schema({ userId: oid('User', { index: true }), title: String, channel: { type: String, enum: ['buyer', 'seller'], default: 'buyer' } }, opts));
export const AiMessage = mongoose.model('AiMessage', new Schema({
  conversationId: oid('AiConversation', { index: true, required: true }),
  role: { type: String, enum: ['user', 'assistant'], required: true },
  content: String, agents: [String], intent: String, cards: [Schema.Types.Mixed], error: Schema.Types.Mixed,
  trace: [Schema.Types.Mixed], mode: String,
}, opts));
export const AiRun = mongoose.model('AiRun', new Schema({
  requestId: { type: String, index: true }, conversationId: oid('AiConversation'),
  agentName: String, provider: String, model: String,
  startedAt: Date, finishedAt: Date, latencyMs: Number,
  inputTokens: Number, outputTokens: Number, modelCalls: { type: Number, default: 0 }, toolCallsCount: { type: Number, default: 0 },
  status: { type: String, enum: ['OK', 'ERROR'] }, errorCode: String, failureStage: String,
}));
export const AiToolExecution = mongoose.model('AiToolExecution', new Schema({
  requestId: String, agentName: String, toolName: String, args: Schema.Types.Mixed, ok: Boolean, errorCode: String, durationMs: Number, resultSummary: String,
}, opts));
export const RiskReport = mongoose.model('RiskReport', new Schema({
  userId: oid('User', { index: true }),
  targetType: { type: String, enum: ['LISTING', 'SELLER'] }, targetId: Schema.Types.ObjectId, targetLabel: String,
  band: String, score: Number, scoreNote: String,
  signals: [Schema.Types.Mixed], evidence: [Schema.Types.Mixed], uncertainties: [String], nextSteps: [String],
  isSynthetic: { type: Boolean, default: true },
}, opts));
export const RiskFeedback = mongoose.model('RiskFeedback', new Schema({
  reportId: oid('RiskReport', { required: true }), userId: oid('User'), comment: { type: String, maxlength: 1000 },
}, opts));
export const AuditLog = mongoose.model('AuditLog', new Schema({
  actorId: oid('User'), action: { type: String, index: true }, entityType: String, entityId: String, meta: Schema.Types.Mixed,
}, opts));

export async function audit(actorId, action, entityType, entityId, meta) {
  return AuditLog.create({ actorId: actorId || undefined, action, entityType, entityId: String(entityId ?? ''), meta });
}
export { mongoose };

// Images uploaded by sellers (listing photos). Served at /api/v1/media/:id.
const mediaSchema = new Schema({
  ownerId: oid('User', { index: true }), mimeType: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'] }, data: Buffer, bytes: Number,
  sha256: { type: String, index: true }, // content fingerprint: the same photo reused as evidence on different returns is a fraud signal
}, opts);
mediaSchema.pre('save', function hashMedia(next) {
  if (this.data && !this.sha256) this.sha256 = crypto.createHash('sha256').update(Buffer.from(this.data.buffer || this.data)).digest('hex');
  next();
});
export const MediaAsset = mongoose.model('MediaAsset', mediaSchema);

// Questions the buyer support agent could not answer from data -> handed to the shop (human).
export const SupportTicket = mongoose.model('SupportTicket', new Schema({
  code: { type: String, unique: true, required: true },
  userId: oid('User', { index: true }), sellerId: oid('Seller', { index: true }), listingId: oid('Listing'), productId: oid('Product'), orderId: oid('Order'),
  question: { type: String, maxlength: 1500 }, reason: { type: String, maxlength: 300 }, aiSummary: { type: String, maxlength: 800 },
  status: { type: String, enum: ['OPEN', 'ANSWERED', 'CLOSED'], default: 'OPEN', index: true },
  answer: { type: String, maxlength: 1500 }, answeredAt: Date,
}, opts));

// Seller's own order ledger for OTHER marketplaces (TrustMart orders come from the Order collection).
export const ChannelOrder = mongoose.model('ChannelOrder', new Schema({
  sellerId: oid('Seller', { index: true, required: true }),
  channel: { type: String, enum: ['SHOPGO', 'MUANHANH'], required: true },
  orderCode: { type: String, required: true },
  placedAt: { type: Date, index: true },
  status: { type: String, enum: ['COMPLETED', 'REFUNDED', 'CANCELLED'], default: 'COMPLETED' },
  categorySlug: String,
  items: [{ name: String, quantity: Number, priceVnd: Number, _id: false }],
  grossVnd: Number,
  sellerShippingVnd: { type: Number, default: 0 }, // shipping the seller agreed to pay (0 = buyer pays)
  isSynthetic: { type: Boolean, default: true },
}, opts).index({ sellerId: 1, channel: 1, orderCode: 1 }, { unique: true }));

// One reconciliation run: uploaded settlement files vs the seller's ledger + fee schedules.
export const ReconciliationRun = mongoose.model('ReconciliationRun', new Schema({
  sellerId: oid('Seller', { index: true, required: true }), userId: oid('User'),
  periodFrom: Date, periodTo: Date,
  files: [Schema.Types.Mixed], summary: Schema.Types.Mixed, channels: [Schema.Types.Mixed], issues: [Schema.Types.Mixed],
  ai: Schema.Types.Mixed, // { mode, summary, disputes: [{channel, text}] }
}, opts));

// ---------------- Trust & Safety (platform-level fraud monitoring, admin only) ----------------
// A case = one detector firing on one entity (seller / buyer). Detectors are deterministic code; the AI agent only
// summarises, groups and prioritises cases for the admin. Every action on a case needs an admin and is audited.
const caseEvidence = new Schema({ type: String, ref: String, note: String }, { _id: false });
export const FraudCase = mongoose.model('FraudCase', new Schema({
  code: { type: String, unique: true, required: true }, // FC-0001
  key: { type: String, unique: true, required: true }, // detector + entity: the same problem found again updates the same case
  detector: { type: String, index: true },
  entityType: { type: String, enum: ['SELLER', 'USER'] },
  entityId: { type: Schema.Types.ObjectId, index: true },
  entityLabel: String,
  relatedSellerIds: [{ type: Schema.Types.ObjectId }],
  severity: { type: String, enum: ['MEDIUM', 'HIGH', 'CRITICAL'], index: true },
  score: Number,
  title: String,
  summary: String,
  signals: [{ code: String, points: Number, detail: String, _id: false }],
  evidence: [caseEvidence],
  impact: { revenueLossVnd: { type: Number, default: 0 }, refundExposureVnd: { type: Number, default: 0 }, fakeGmvVnd: { type: Number, default: 0 }, note: String },
  recommendedActions: [String],
  status: { type: String, enum: ['NEW', 'REVIEWING', 'ACTIONED', 'DISMISSED'], default: 'NEW', index: true },
  stillDetected: { type: Boolean, default: true },
  firstSeenAt: Date, lastSeenAt: Date, escalatedAt: Date, lastScanId: Schema.Types.ObjectId,
  history: [{ at: { type: Date, default: Date.now }, actor: String, action: String, note: String, _id: false }],
  isSynthetic: { type: Boolean, default: false },
}, opts));

export const FraudScan = mongoose.model('FraudScan', new Schema({
  trigger: { type: String, enum: ['MANUAL', 'CRON', 'TEST'], default: 'MANUAL' },
  triggeredBy: oid('User'),
  startedAt: Date, finishedAt: Date, durationMs: Number,
  windowDays: Number,
  stats: Schema.Types.Mixed, // { sellers, users, orders, returns, reviews, findings, newCases, escalated, reopened, cleared, open }
  newCaseCodes: [String], escalatedCaseCodes: [String],
  evaluation: Schema.Types.Mixed, // precision / recall against the synthetic ground truth
  report: { mode: String, text: String, fallbackReason: String, model: String },
  alert: { sent: Boolean, error: String },
}, opts));

// Answer key for the SYNTHETIC fraud lab (and the base seed scenarios). Detectors never read it; it is only used to
// score the scan (precision / recall) so the admin can see how well the agent checks itself.
export const FraudGroundTruth = mongoose.model('FraudGroundTruth', new Schema({
  entityType: { type: String, enum: ['SELLER', 'USER'] }, entityId: Schema.Types.ObjectId, entityCode: { type: String, unique: true },
  label: { type: String, enum: ['FRAUD', 'INNOCENT'] }, scenario: String, expectedDetectors: [String], note: String,
  source: { type: String, enum: ['FRAUD_LAB', 'BASE_SEED'] },
}, opts));

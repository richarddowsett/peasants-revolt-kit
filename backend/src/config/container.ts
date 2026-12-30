// Driven (Outbound) Adapters
import { FirestoreAdminProductRepositoryAdapter } from '../adapters/outbound/db/FirestoreAdminProductRepositoryAdapter';
import { FirestoreAdminOrderRepositoryAdapter } from '../adapters/outbound/db/FirestoreAdminOrderRepositoryAdapter';
import { MonzoPaymentGatewayAdapter } from '../adapters/outbound/payment/MonzoPaymentGatewayAdapter';
import { PasswordAdminAuthAdapter } from '../adapters/outbound/auth/PasswordAdminAuthAdapter';
import { FirebaseAdminStorageAdapter } from '../adapters/outbound/storage/FirebaseAdminStorageAdapter';
import { FirestoreAdminFeatureFlagRepositoryAdapter } from '../adapters/outbound/db/FirestoreAdminFeatureFlagRepositoryAdapter';
import { FirestoreEventRepositoryAdapter } from '../adapters/outbound/db/FirestoreEventRepositoryAdapter';
import { FirestoreEventTicketRepositoryAdapter } from '../adapters/outbound/db/FirestoreEventTicketRepositoryAdapter';
import { FirestoreEventBroadcastEmailRepositoryAdapter } from '../adapters/outbound/db/FirestoreEventBroadcastEmailRepositoryAdapter';
import { FirestoreSwapRepositoryAdapter } from '../adapters/outbound/db/FirestoreSwapRepositoryAdapter';
import { ResendTicketEmailAdapter } from '../adapters/outbound/email/ResendTicketEmailAdapter';
import { ErrorObservabilityAdapter } from '../adapters/outbound/observability/ErrorObservabilityAdapter';
import { createGlobalErrorMiddleware } from '../adapters/inbound/http/errorMiddleware';
import { createRequireAdminAuth } from '../adapters/inbound/http/authMiddleware';
import { adminAuth } from '../adapters/outbound/db/FirebaseAdminConfig';

// Core Use Cases (Implementing Inbound Ports)
import { GetProductsUseCase } from '../domain/usecases/GetProductsUseCase';
import { ManageProductUseCase } from '../domain/usecases/ManageProductUseCase';
import { CreateOrderUseCase } from '../domain/usecases/CreateOrderUseCase';
import { GetUserOrdersUseCase } from '../domain/usecases/GetUserOrdersUseCase';
import { UpdateOrderStatusUseCase } from '../domain/usecases/UpdateOrderStatusUseCase';
import { GetFeatureFlagUseCase } from '../domain/usecases/GetFeatureFlagUseCase';
import { SetFeatureFlagUseCase } from '../domain/usecases/SetFeatureFlagUseCase';
import {
  CreateEventUseCase,
  DeleteEventUseCase,
  GetEventByIdUseCase,
  ListEventsUseCase,
  PurchaseEventTicketUseCase,
  UpdateEventTicketStatusUseCase,
  UpdateEventUseCase,
  VerifyAndCheckInEventTicketUseCase,
} from '../domain/usecases/EventsUseCases';
import {
  ListEventBroadcastEmailsUseCase,
  ListEventBroadcastRecipientsUseCase,
  PreviewEventBroadcastEmailUseCase,
  SendEventBroadcastEmailUseCase,
} from '../domain/usecases/EventBroadcastEmailUseCases';
import {
  CompleteSwapMatchUseCase,
  CreateSwapUseCase,
  DeleteSwapUseCase,
  DissolveSwapMatchUseCase,
  ListAdminSwapsUseCase,
  ListPublicSwapsUseCase,
  RecalculateSwapMatchesUseCase,
} from '../domain/usecases/SwapsUseCases';

// Driving (Inbound) HTTP Controllers
import { ProductsController } from '../adapters/inbound/http/ProductsController';
import { OrdersController } from '../adapters/inbound/http/OrdersController';
import { AdminController } from '../adapters/inbound/http/AdminController';
import { UploadController } from '../adapters/inbound/http/UploadController';
import { FeatureFlagsController } from '../adapters/inbound/http/FeatureFlagsController';
import { EventsController } from '../adapters/inbound/http/EventsController';
import { SwapsController } from '../adapters/inbound/http/SwapsController';

// 1. Instantiate Driven (Outbound) Adapters
const productRepoAdapter = new FirestoreAdminProductRepositoryAdapter();
const orderRepoAdapter = new FirestoreAdminOrderRepositoryAdapter();
const paymentGatewayAdapter = new MonzoPaymentGatewayAdapter();
const adminAuthAdapter = new PasswordAdminAuthAdapter();
const storageAdapter = new FirebaseAdminStorageAdapter();
const featureFlagRepoAdapter = new FirestoreAdminFeatureFlagRepositoryAdapter();
const eventRepoAdapter = new FirestoreEventRepositoryAdapter();
const eventTicketRepoAdapter = new FirestoreEventTicketRepositoryAdapter();
const eventBroadcastEmailRepoAdapter = new FirestoreEventBroadcastEmailRepositoryAdapter();
const swapRepoAdapter = new FirestoreSwapRepositoryAdapter();
export const errorObservabilityAdapter = new ErrorObservabilityAdapter();
const ticketEmailAdapter = new ResendTicketEmailAdapter(
  undefined,
  undefined,
  errorObservabilityAdapter
);

// 2. Instantiate Core Use Cases (Injecting Driven Outbound Adapters)
const getProductsUseCase = new GetProductsUseCase(productRepoAdapter);
const manageProductUseCase = new ManageProductUseCase(productRepoAdapter);
const createOrderUseCase = new CreateOrderUseCase(
  orderRepoAdapter,
  paymentGatewayAdapter,
  featureFlagRepoAdapter
);
const getUserOrdersUseCase = new GetUserOrdersUseCase(orderRepoAdapter, eventTicketRepoAdapter);
const getFeatureFlagUseCase = new GetFeatureFlagUseCase(featureFlagRepoAdapter);
const setFeatureFlagUseCase = new SetFeatureFlagUseCase(featureFlagRepoAdapter);

const listEventsUseCase = new ListEventsUseCase(eventRepoAdapter, eventTicketRepoAdapter);
const getEventByIdUseCase = new GetEventByIdUseCase(eventRepoAdapter, eventTicketRepoAdapter);
const createEventUseCase = new CreateEventUseCase(eventRepoAdapter);
const updateEventUseCase = new UpdateEventUseCase(eventRepoAdapter);
const deleteEventUseCase = new DeleteEventUseCase(eventRepoAdapter);
const purchaseEventTicketUseCase = new PurchaseEventTicketUseCase(
  eventRepoAdapter,
  eventTicketRepoAdapter,
  paymentGatewayAdapter,
  ticketEmailAdapter
);
const updateEventTicketStatusUseCase = new UpdateEventTicketStatusUseCase(
  eventTicketRepoAdapter,
  eventRepoAdapter,
  ticketEmailAdapter
);
const verifyAndCheckInEventTicketUseCase = new VerifyAndCheckInEventTicketUseCase(
  eventTicketRepoAdapter
);
const listEventBroadcastRecipientsUseCase = new ListEventBroadcastRecipientsUseCase(
  eventRepoAdapter,
  eventTicketRepoAdapter
);
const listEventBroadcastEmailsUseCase = new ListEventBroadcastEmailsUseCase(
  eventRepoAdapter,
  eventBroadcastEmailRepoAdapter
);
const previewEventBroadcastEmailUseCase = new PreviewEventBroadcastEmailUseCase(
  eventRepoAdapter
);
const sendEventBroadcastEmailUseCase = new SendEventBroadcastEmailUseCase(
  eventRepoAdapter,
  eventTicketRepoAdapter,
  eventBroadcastEmailRepoAdapter,
  ticketEmailAdapter
);

const updateOrderStatusUseCase = new UpdateOrderStatusUseCase(
  orderRepoAdapter,
  updateEventTicketStatusUseCase
);

const listPublicSwapsUseCase = new ListPublicSwapsUseCase(swapRepoAdapter);
const listAdminSwapsUseCase = new ListAdminSwapsUseCase(swapRepoAdapter);
const createSwapUseCase = new CreateSwapUseCase(swapRepoAdapter, productRepoAdapter);
const completeSwapMatchUseCase = new CompleteSwapMatchUseCase(swapRepoAdapter);
const dissolveSwapMatchUseCase = new DissolveSwapMatchUseCase(swapRepoAdapter);
const deleteSwapUseCase = new DeleteSwapUseCase(swapRepoAdapter);
const recalculateSwapMatchesUseCase = new RecalculateSwapMatchesUseCase(swapRepoAdapter);

// 3. Instantiate Driving (Inbound) HTTP Controllers (Injecting Core Use Cases / Ports)
export const productsController = new ProductsController(
  getProductsUseCase,
  manageProductUseCase,
  errorObservabilityAdapter
);
export const ordersController = new OrdersController(
  createOrderUseCase,
  getUserOrdersUseCase,
  updateOrderStatusUseCase,
  errorObservabilityAdapter,
  adminAuthAdapter,
  adminAuth
);
export const requireAdminAuth = createRequireAdminAuth(adminAuthAdapter);
export const adminController = new AdminController(
  adminAuthAdapter,
  errorObservabilityAdapter
);
export const uploadController = new UploadController(
  storageAdapter,
  errorObservabilityAdapter
);
export const featureFlagsController = new FeatureFlagsController(
  getFeatureFlagUseCase,
  setFeatureFlagUseCase,
  errorObservabilityAdapter
);
export const eventsController = new EventsController(
  listEventsUseCase,
  getEventByIdUseCase,
  createEventUseCase,
  updateEventUseCase,
  deleteEventUseCase,
  purchaseEventTicketUseCase,
  updateEventTicketStatusUseCase,
  verifyAndCheckInEventTicketUseCase,
  eventTicketRepoAdapter,
  errorObservabilityAdapter,
  listEventBroadcastRecipientsUseCase,
  listEventBroadcastEmailsUseCase,
  previewEventBroadcastEmailUseCase,
  sendEventBroadcastEmailUseCase
);
export const swapsController = new SwapsController(
  listPublicSwapsUseCase,
  listAdminSwapsUseCase,
  createSwapUseCase,
  completeSwapMatchUseCase,
  dissolveSwapMatchUseCase,
  deleteSwapUseCase,
  recalculateSwapMatchesUseCase,
  errorObservabilityAdapter
);
export const globalErrorMiddleware = createGlobalErrorMiddleware(errorObservabilityAdapter);

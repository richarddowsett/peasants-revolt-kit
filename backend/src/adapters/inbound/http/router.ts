import { Router } from 'express';
import multer from 'multer';
import {
  productsController,
  ordersController,
  adminController,
  uploadController,
  featureFlagsController,
  eventsController,
  swapsController,
  requireAdminAuth,
} from '../../../config/container';

const upload = multer({ storage: multer.memoryStorage() });

export const apiRouter = Router();

// Health check
apiRouter.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'Peasants Running Kit Hexagonal Backend API' });
});

// Admin Auth
apiRouter.post('/admin/login', (req, res) => adminController.login(req, res));

// Feature Flags
apiRouter.get('/feature-flags', (req, res) => featureFlagsController.getFlags(req, res));
apiRouter.get('/feature-flags/:id', (req, res) => featureFlagsController.getFlag(req, res));
apiRouter.patch('/feature-flags/:id', requireAdminAuth, (req, res) =>
  featureFlagsController.setFlag(req, res)
);
apiRouter.post('/feature-flags/:id', requireAdminAuth, (req, res) =>
  featureFlagsController.setFlag(req, res)
);

// Products
apiRouter.get('/products', (req, res) => productsController.getProducts(req, res));
apiRouter.post('/products', requireAdminAuth, (req, res) =>
  productsController.saveProduct(req, res)
);
apiRouter.delete('/products/:id', requireAdminAuth, (req, res) =>
  productsController.deleteProduct(req, res)
);

// Image Upload (single or multiple files via multipart, or signed URL for direct bucket upload)
apiRouter.post('/upload', requireAdminAuth, upload.any(), (req, res) =>
  uploadController.uploadImage(req, res)
);
apiRouter.post('/upload/signed-url', requireAdminAuth, (req, res) =>
  uploadController.getSignedUploadUrl(req, res)
);

// Orders
apiRouter.post('/orders', (req, res) => ordersController.createOrder(req, res));
apiRouter.get('/orders', (req, res) => ordersController.getOrders(req, res));
apiRouter.patch('/orders/:id/status', requireAdminAuth, (req, res) =>
  ordersController.updateStatus(req, res)
);

// Club Events & Tickets
apiRouter.post('/events/verify-qr', requireAdminAuth, (req, res) =>
  eventsController.verifyAndCheckInQr(req, res)
);
apiRouter.get('/events', (req, res) => eventsController.listEvents(req, res));
apiRouter.get('/events/:id', (req, res) => eventsController.getEventById(req, res));
apiRouter.post('/events', requireAdminAuth, (req, res) => eventsController.createEvent(req, res));
apiRouter.put('/events/:id', requireAdminAuth, (req, res) =>
  eventsController.updateEvent(req, res)
);
apiRouter.delete('/events/:id', requireAdminAuth, (req, res) =>
  eventsController.deleteEvent(req, res)
);
apiRouter.post('/events/:id/tickets', (req, res) => eventsController.purchaseTicket(req, res));
apiRouter.get('/events/:id/tickets', requireAdminAuth, (req, res) =>
  eventsController.listEventTickets(req, res)
);
apiRouter.get('/events/:id/emails', requireAdminAuth, (req, res) =>
  eventsController.listEventBroadcastEmails(req, res)
);
apiRouter.get('/events/:id/emails/recipients', requireAdminAuth, (req, res) =>
  eventsController.listEventBroadcastRecipients(req, res)
);
apiRouter.post('/events/:id/emails/preview', requireAdminAuth, (req, res) =>
  eventsController.previewEventBroadcastEmail(req, res)
);
apiRouter.post('/events/:id/emails/send', requireAdminAuth, (req, res) =>
  eventsController.sendEventBroadcastEmail(req, res)
);
apiRouter.patch('/event-tickets/:ticketId/status', requireAdminAuth, (req, res) =>
  eventsController.updateTicketStatus(req, res)
);
apiRouter.post('/event-tickets/:ticketId/resend-email', requireAdminAuth, (req, res) =>
  eventsController.resendTicketEmail(req, res)
);

// Kit Swaps (Public & Admin)
apiRouter.get('/swaps', (req, res) => swapsController.listPublicSwaps(req, res));
apiRouter.post('/swaps', (req, res) => swapsController.createSwap(req, res));
apiRouter.get('/admin/swaps', requireAdminAuth, (req, res) =>
  swapsController.listAdminSwaps(req, res)
);
apiRouter.post('/admin/swaps/recalculate', requireAdminAuth, (req, res) =>
  swapsController.recalculateMatches(req, res)
);
apiRouter.patch('/admin/swaps/matches/:matchId/complete', requireAdminAuth, (req, res) =>
  swapsController.completeMatch(req, res)
);
apiRouter.delete('/admin/swaps/matches/:matchId', requireAdminAuth, (req, res) =>
  swapsController.dissolveMatch(req, res)
);
apiRouter.delete('/admin/swaps/:swapId', requireAdminAuth, (req, res) =>
  swapsController.deleteSwap(req, res)
);

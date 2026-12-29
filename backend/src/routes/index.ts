import { Router } from 'express';
import { traceIdMiddleware } from '../utils/helpers';
import { authenticateToken, optionalAuth, requireRole } from '../middlewares/authMiddleware';
import { authLimiter, otpLimiter } from '../middlewares/rateLimitMiddleware';
import { validateBody } from '../middlewares/validateMiddleware';
import {
  registerSchema,
  loginSchema,
  refreshSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyConfirmSchema,
  changePasswordSchema,
  deactivateAccountSchema
} from '../validators/authValidators';
import {
  eligibilityCheckSchema,
  createEligibilityRuleSchema,
  saveDraftSchema,
  submitApplicationSchema,
  cancelApplicationSchema,
  adminReviewApplicationSchema
} from '../validators/domainValidators';
import {
  documentReviewSchema,
  digiLockerConnectSchema,
  grantConsentSchema,
  renewConsentSchema
} from '../validators/phase3Validators';
import {
  updateNotificationPrefsSchema,
  toggleSuspendUserSchema,
  createServiceSchema,
  updateServiceSchema
} from '../validators/phase4Validators';

import * as authCtrl from '../controllers/authController';
import * as profileCtrl from '../controllers/profileController';
import * as dashboardCtrl from '../controllers/dashboardController';
import * as notifCtrl from '../controllers/notificationsController';
import * as servicesCtrl from '../controllers/servicesController';
import * as eligibilityCtrl from '../controllers/eligibilityController';
import * as documentsCtrl from '../controllers/documentsController';
import * as consentCtrl from '../controllers/consentController';
import * as appCtrl from '../controllers/applicationsController';
import * as grievanceCtrl from '../controllers/grievancesController';
import * as adminCtrl from '../controllers/adminController';
import * as aiCtrl from '../controllers/aiController';

const router = Router();
router.use(traceIdMiddleware);

// Auth Routes (Rate-limited + Zod validated)
router.post('/auth/register', authLimiter, validateBody(registerSchema), authCtrl.register);
router.post('/auth/login', authLimiter, validateBody(loginSchema), authCtrl.login);
router.post('/auth/refresh', authLimiter, validateBody(refreshSchema), authCtrl.refresh);
router.post('/auth/logout', authCtrl.logout);
router.post('/auth/logout-all', authenticateToken, authCtrl.logoutAll);
router.get('/auth/sessions', authenticateToken, authCtrl.getSessions);
router.get('/auth/me', authenticateToken, authCtrl.getMe);

// Password Management & Account Lifecycle
router.post('/auth/forgot-password', otpLimiter, validateBody(forgotPasswordSchema), authCtrl.forgotPassword);
router.post('/auth/reset-password', otpLimiter, validateBody(resetPasswordSchema), authCtrl.resetPassword);
router.post('/auth/change-password', authenticateToken, authLimiter, validateBody(changePasswordSchema), authCtrl.changePassword);
router.delete('/auth/account', authenticateToken, authLimiter, validateBody(deactivateAccountSchema), authCtrl.deactivateAccount);

// Email & Mobile Verification
router.post('/auth/verify-email/request', authenticateToken, otpLimiter, authCtrl.requestEmailVerification);
router.post('/auth/verify-email/confirm', authenticateToken, otpLimiter, validateBody(verifyConfirmSchema), authCtrl.confirmEmailVerification);
router.post('/auth/verify-mobile/request', authenticateToken, otpLimiter, authCtrl.requestMobileVerification);
router.post('/auth/verify-mobile/confirm', authenticateToken, otpLimiter, validateBody(verifyConfirmSchema), authCtrl.confirmMobileVerification);

// Profile & Citizen Dashboard
router.get('/profile', authenticateToken, profileCtrl.getProfile);
router.patch('/profile', authenticateToken, profileCtrl.updateProfile);
router.get('/dashboard/summary', authenticateToken, dashboardCtrl.getCitizenDashboardSummary);

// Notifications & Preferences
router.get('/notifications', authenticateToken, notifCtrl.getNotifications);
router.patch('/notifications/:id/read', authenticateToken, notifCtrl.markAsRead);
router.post('/notifications/read-all', authenticateToken, notifCtrl.markAllAsRead);
router.get('/notifications/preferences', authenticateToken, notifCtrl.getPreferences);
router.patch('/notifications/preferences', authenticateToken, validateBody(updateNotificationPrefsSchema), notifCtrl.updatePreferences);

// Services Catalog, Bookmarks & Open Data
router.get('/services', servicesCtrl.getAllServices);
router.get('/services/recommendations', optionalAuth, servicesCtrl.getServiceRecommendations);
router.get('/services/open-data', servicesCtrl.getPublicDatasets);
router.get('/services/bookmarks', authenticateToken, servicesCtrl.getBookmarks);
router.post('/services/:id/bookmark', authenticateToken, servicesCtrl.addBookmark);
router.delete('/services/:id/bookmark', authenticateToken, servicesCtrl.removeBookmark);
router.get('/services/:id', servicesCtrl.getServiceById);

// Eligibility Rules & Check (optionalAuth records history for signed-in citizens)
router.get('/eligibility/rules', eligibilityCtrl.listActiveRules);
router.get('/eligibility/history', authenticateToken, eligibilityCtrl.getEligibilityHistory);
router.post('/eligibility/check', optionalAuth, validateBody(eligibilityCheckSchema), eligibilityCtrl.checkEligibility);

// Documents Vault & DigiLocker Integration
router.get('/documents', authenticateToken, documentsCtrl.getDocuments);
router.post('/documents', authenticateToken, documentsCtrl.uploadMiddleware.single('file'), documentsCtrl.uploadDocument);
router.get('/documents/digilocker/status', authenticateToken, documentsCtrl.getDigiLockerStatus);
router.post('/documents/digilocker/connect', authenticateToken, validateBody(digiLockerConnectSchema), documentsCtrl.connectDigiLocker);
router.get('/documents/digilocker', authenticateToken, documentsCtrl.getDigiLockerDocs);
router.post('/documents/digilocker/disconnect', authenticateToken, documentsCtrl.disconnectDigiLocker);
router.get('/documents/:id/preview', authenticateToken, documentsCtrl.previewDocument);
router.get('/documents/:id/download', authenticateToken, documentsCtrl.downloadDocument);
router.delete('/documents/:id', authenticateToken, documentsCtrl.deleteDocument);

// Consent Records
router.post('/consents', authenticateToken, validateBody(grantConsentSchema), consentCtrl.grantConsent);
router.get('/consents', authenticateToken, consentCtrl.getConsents);
router.post('/consents/:id/revoke', authenticateToken, consentCtrl.revokeConsent);
router.post('/consents/:id/deny', authenticateToken, consentCtrl.denyConsent);
router.post('/consents/:id/renew', authenticateToken, validateBody(renewConsentSchema), consentCtrl.renewConsent);

// Application Submissions & Gateway Interoperability
router.post('/applications/draft', authenticateToken, validateBody(saveDraftSchema), appCtrl.saveDraft);
router.post('/applications', authenticateToken, validateBody(submitApplicationSchema), appCtrl.submitApplication);
router.get('/applications', authenticateToken, appCtrl.getApplications);
router.get('/applications/track', optionalAuth, appCtrl.trackByReference);
router.get('/applications/track/:ref', optionalAuth, appCtrl.trackByReference);
router.get('/applications/:id', authenticateToken, appCtrl.getApplicationById);
router.post('/applications/:id/cancel', authenticateToken, validateBody(cancelApplicationSchema), appCtrl.cancelApplication);
router.post('/applications/:id/reapply', authenticateToken, appCtrl.reapplyApplication);
router.post('/applications/:id/refresh-status', authenticateToken, appCtrl.refreshStatus);

// Grievances
router.post('/grievances', authenticateToken, grievanceCtrl.lodgeGrievance);
router.get('/grievances', authenticateToken, grievanceCtrl.getGrievances);

// AI Mitra RAG Helpdesk (optionalAuth enriches with signed-in user's own app status)
router.post('/ai/chat', optionalAuth, validateBody(aiCtrl.aiChatSchema), aiCtrl.chatWithRag);

// Admin Overview, Users, Services & Exports (Requires ADMIN role)
router.get('/admin/overview', authenticateToken, requireRole(['ADMIN']), adminCtrl.getAdminOverview);
router.get('/admin/users', authenticateToken, requireRole(['ADMIN']), adminCtrl.listCitizens);
router.patch('/admin/users/:id/suspend', authenticateToken, requireRole(['ADMIN']), validateBody(toggleSuspendUserSchema), adminCtrl.toggleUserSuspension);
router.post('/admin/services', authenticateToken, requireRole(['ADMIN']), validateBody(createServiceSchema), adminCtrl.createService);
router.patch('/admin/services/:id', authenticateToken, requireRole(['ADMIN']), validateBody(updateServiceSchema), adminCtrl.updateService);
router.get('/admin/apis', authenticateToken, requireRole(['ADMIN']), adminCtrl.getApiRegistries);
router.patch('/admin/apis/:id', authenticateToken, requireRole(['ADMIN']), adminCtrl.toggleFailureSimulation);
router.get('/admin/connectors/health', authenticateToken, requireRole(['ADMIN']), adminCtrl.getHealthMetrics);
router.get('/admin/transactions', authenticateToken, requireRole(['ADMIN']), adminCtrl.getApiTransactions);
router.get('/admin/audit-logs', authenticateToken, requireRole(['ADMIN']), adminCtrl.getAuditLogs);
router.get('/admin/reports/export', authenticateToken, requireRole(['ADMIN']), adminCtrl.exportReport);

// Admin Eligibility Rules Management
router.get('/admin/eligibility-rules', authenticateToken, requireRole(['ADMIN']), eligibilityCtrl.adminListRules);
router.post('/admin/eligibility-rules', authenticateToken, requireRole(['ADMIN']), validateBody(createEligibilityRuleSchema), eligibilityCtrl.adminCreateRule);
router.patch('/admin/eligibility-rules/:id', authenticateToken, requireRole(['ADMIN']), eligibilityCtrl.adminToggleRuleActive);

// Admin / Department Operator Application Review Queue
router.get('/admin/applications', authenticateToken, requireRole(['ADMIN', 'DEPARTMENT_OPERATOR']), appCtrl.adminListApplications);
router.patch('/admin/applications/:id/review', authenticateToken, requireRole(['ADMIN', 'DEPARTMENT_OPERATOR']), validateBody(adminReviewApplicationSchema), appCtrl.adminReviewApplication);

// Admin Document Verification & Consent Monitoring
router.get('/admin/documents', authenticateToken, requireRole(['ADMIN', 'DEPARTMENT_OPERATOR']), documentsCtrl.adminListDocuments);
router.patch('/admin/documents/:id/review', authenticateToken, requireRole(['ADMIN', 'DEPARTMENT_OPERATOR']), validateBody(documentReviewSchema), documentsCtrl.adminReviewDocument);
router.get('/admin/consents', authenticateToken, requireRole(['ADMIN']), consentCtrl.adminListConsents);

export default router;

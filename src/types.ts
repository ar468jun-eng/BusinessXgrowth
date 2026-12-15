export interface Business {
  id: string;
  authUserId?: string;
  code: string;
  name: string;
  type: string;
  businessType?: string;
  email: string;
  mobile: string;
  countryName?: string;
  countryCode?: string;
  mobileNumber?: string;
  fullPhoneNumber?: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  currency?: string;
  currencyCode?: string;
  currencySymbol?: string;
  defaultPaymentType: 'Daily' | 'Monthly' | 'Hourly' | 'Daily Wage';
  ownerName: string;
  ownerEmail: string;
  ownerMobile?: string;
  logoUrl?: string;
  status?: 'Approved' | 'Pending' | 'Suspended';
  createdAt?: string;
  updatedAt?: string;
  joiningDate?: string;
  pin?: string;
  timezone?: string;
  temporaryPin?: string;
  pinStatus?: 'Temporary' | 'Active' | 'Permanent';
  mustChangePassword?: boolean;
  temporaryPinCreatedAt?: string;
  maxShiftDuration?: number;
  gracePeriodMinutes?: number;
  autoCheckoutHours?: number;
  payrollCycle?: string;
  welcomeEmailSent?: boolean;
  welcomeEmailSentAt?: string;
}

export interface Worker {
  id: string;
  employeeCode?: string;
  authUserId?: string;
  businessCode: string;
  fullName: string;
  mobileNumber: string;
  countryName?: string;
  countryCode?: string;
  fullPhoneNumber?: string;
  emailAddress: string;
  paymentType: 'Daily' | 'Hourly' | 'Monthly';
  salaryAmount: number;
  joiningDate: string;
  status: 'Active' | 'Onboarding' | 'Probation' | 'Archived' | 'Deactivated' | 'Invitation Sent' | 'Invitation Accepted' | 'Invitation Expired';
  avatarUrl?: string;
  temporaryPin?: string;
  pin?: string;
  pinStatus?: 'Temporary' | 'Active' | 'Permanent';
  invitationToken?: string;
  invitationStatus?: 'Invitation Sent' | 'Invitation Accepted' | 'Accepted' | 'Active' | 'Invitation Expired';
  lastLoginAt?: string;
  createdAt?: string;
  address?: string;
  emergencyContact?: string;
  personalNotes?: string;
  mustChangePassword?: boolean;
  temporaryPinCreatedAt?: string;
  profileCompleted?: boolean;
  dob?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  profilePhoto?: string;
  designation?: string;
  department?: string;
}

export interface Attendance {
  id: string;
  workerId: string;
  date: string; // YYYY-MM-DD
  checkIn?: string; // HH:MM AM/PM
  checkOut?: string; // HH:MM AM/PM
  status: 'Present' | 'Absent' | 'Half Day' | 'Leave' | 'Holiday';
  totalDuration?: string; // e.g. "09h 07m"
  otHours?: string; // e.g. "+1h 07m"
  managerNotes?: string;
  autoCheckedOut?: boolean;
  workplaceId?: string;
  workplaceName?: string;
  checkInLatitude?: number;
  checkInLongitude?: number;
  checkInAccuracy?: number;
  checkInDistance?: number; // in metres
  checkInWithinGeofence?: boolean;
  checkInStatus?: 'VERIFIED' | 'OUTSIDE_RADIUS' | 'INSUFFICIENT_ACCURACY' | 'PERMISSION_DENIED' | 'LOCATION_UNAVAILABLE' | 'MANUAL_ENTRY';
  checkOutLatitude?: number;
  checkOutLongitude?: number;
  checkOutAccuracy?: number;
  checkOutDistance?: number;
  checkOutWithinGeofence?: boolean;
  approvalStatus?: 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED';
  approvalReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  isFieldDuty?: boolean;
  clientVisitPurpose?: string;
}

export interface CorrectionRequest {
  id: string;
  workerId: string;
  workerName: string;
  date: string;
  currentCheckIn?: string;
  currentCheckOut?: string;
  requestedCheckIn: string;
  requestedCheckOut: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  createdAt: string;
  attendanceId?: string;
  processedBy?: string;
  processedAt?: string;
  managerNotes?: string;
}

export interface LeaveRequest {
  id: string;
  workerId: string;
  workerName: string;
  startDate: string;
  endDate: string;
  type: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  createdAt: string;
}

export interface Payment {
  id: string;
  workerId: string;
  periodName: string; // e.g., "October 2023"
  payDate: string; // e.g., "Nov 1, 2023"
  netPay: number;
  baseSalary: number;
  bonus: number;
  advances: number;
  deductions: number;
  status: 'Paid' | 'Pending';
  periodRange: string; // e.g., "Oct 01 - Oct 15, 2023"
  processedAt?: string;
}

export interface AppNotification {
  id: string;
  businessId: string;
  userId: string;
  userRole: 'owner' | 'worker';
  type: string;
  title: string;
  message: string;
  referenceId?: string;
  isRead: boolean;
  createdAt: string;
  recipientType?: 'individual' | 'broadcast' | string;
  recipientName?: string;
  createdBy?: string;
  readAt?: string;
}

export interface LiveActivity {
  id: string;
  businessId: string;
  workerId: string;
  workerName: string;
  type: 'PunchIn' | 'PunchOut' | 'AutoCheckOut' | 'CorrectionRequest' | 'CorrectionApproved' | 'CorrectionRejected' | 'LeaveRequest' | 'LeaveApproved' | 'LeaveRejected' | 'WorkerAdded' | 'WorkerDeactivated' | 'SalaryPaid' | 'WageGenerated' | 'WagePaid' | 'NotificationSent';
  activity: string;
  time: string;
  date: string;
  duration?: string;
}

export interface WageAdjustment {
  id: string;
  type: 'positive' | 'negative'; // positive = Bonus/Allowance, negative = Advance/Deduction
  title: string;
  amount: number;
  remarks?: string;
}

export interface WagePaymentRecord {
  id: string;
  paymentDate: string; // YYYY-MM-DD
  amount: number;
  paymentMethod: 'Cash' | 'Bank Transfer' | 'UPI' | 'Cheque' | 'Other';
  referenceNumber?: string;
  remarks?: string;
}

export interface EmployeeWageSnapshot {
  workerId: string;
  workerName: string;
  paymentType: 'Monthly' | 'Daily' | 'Hourly';
  rate: number; // raw rate (Monthly Salary, Daily Rate, or Hourly Rate)
  
  // Math breakdowns
  daysInMonth: number;
  weeklyOffs: number;
  workingDays: number; // daysInMonth - weeklyOffs
  presentDays: number; // Present + 0.5 * Half Day
  approvedLeaves: number; // approved leave requests count in the period
  payableDays: number; // presentDays + (approvedLeavePaid ? approvedLeaves : 0)
  hoursWorked: number; // parsed total duration
  
  calculatedWage: number; // salary computed by engine
  adjustments: WageAdjustment[];
  finalWage: number; // calculatedWage + positive - negative adjustments
  
  paidAmount: number; // total payments recorded
  paymentStatus: 'Unpaid' | 'Partially Paid' | 'Paid';
  payments: WagePaymentRecord[];
}

export interface WageSnapshot {
  id: string; // e.g., "wg-b01-2026-07"
  businessCode: string;
  month: string; // YYYY-MM (e.g. "2026-07")
  status: 'Draft' | 'Generated' | 'Paid' | 'Closed' | 'Final';
  createdAt: string;
  updatedAt: string;
  generatedAt?: string;
  approvedLeavePaid: boolean;
  weeklyOffDays: string[]; // ["Sunday"]
  employeeWages: EmployeeWageSnapshot[];
}

export interface WageSettings {
  approvedLeavePaid: boolean;
  weeklyOffDays: string[]; // e.g., ["Sunday"]
  currency: string; // "$", "₹", "€", "£" etc.
  maxShiftDurationHours?: number; // default 14 hours (configurable: 8, 10, 12, 14, 16)
  defaultPaymentType?: 'Monthly' | 'Daily' | 'Hourly' | 'Daily Wage' | string;
  dateFormat?: string;
  timezone?: string;
  notificationPreferences?: {
    email: boolean;
    push: boolean;
  };
  futurePayrollRules?: any;
  futureTaxRules?: any;
  futureRegionalPreferences?: any;
}

export type BusinessSettings = WageSettings;

export interface EmailLog {
  id: string;
  emailType?: string;
  recipientEmail?: string;
  to?: string;
  subject: string;
  body?: string;
  status: string;
  attempts?: number;
  provider?: string;
  errorMessage?: string | null;
  messageId?: string | null;
  createdAt?: string;
  sentAt?: string | null;
  nextRetryAt?: number | null;
  htmlContent?: string | null;
  businessCode?: string;
}

// ====================================================================
// Real-Time Chat Interfaces (Owner ↔ Employee & Employee ↔ Employee)
// ====================================================================
export interface ChatConversation {
  id: string;
  businessId?: string;
  businessCode: string;
  type?: 'owner_worker' | 'worker_worker';
  participantIds?: string[];
  workerId: string;
  workerName: string;
  workerAvatar?: string;
  workerDesignation?: string;
  participant2Id?: string;
  participant2Name?: string;
  participant2Avatar?: string;
  participant2Designation?: string;
  ownerId?: string;
  ownerName?: string;
  createdAt: string;
  updatedAt: string;
  lastMessage?: string;
  lastMessageAt?: string;
  lastMessageSenderRole?: 'admin' | 'worker';
  lastMessageSenderId?: string;
  unreadCount?: number;
  workerOnline?: boolean;
  workerLastSeen?: string;
  ownerOnline?: boolean;
  ownerLastSeen?: string;
  isTyping?: boolean;
  typingUserRole?: 'admin' | 'worker';
}

export interface ConversationParticipant {
  id: string;
  conversationId: string;
  userId: string;
  workerId?: string;
  userRole: 'admin' | 'worker';
  joinedAt: string;
  lastReadAt?: string;
}

export interface ChatMessage {
  id: string;
  clientMessageId?: string;
  conversationId: string;
  businessCode: string;
  senderUserId: string;
  senderWorkerId?: string;
  senderRole: 'admin' | 'worker';
  senderName?: string;
  message: string;
  content: string; // Canonical message content
  text?: string;
  messageType?: 'text' | 'image' | 'system';
  createdAt: string;
  updatedAt?: string;
  isDeleted?: boolean;
  isRead?: boolean;
  readAt?: string;
  status?: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
}

export type RealtimeStatus = 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'RECONNECTING';

export interface ChatActivityEvent {
  type: 'chat:activity' | 'chat:new_message';
  conversationId: string;
  businessCode: string;
  messageId: string;
  clientMessageId?: string;
  conversationType?: 'owner_worker' | 'worker_worker';
  participantIds?: string[];
  workerId?: string;
  workerName?: string;
  participant2Id?: string;
  participant2Name?: string;
  senderUserId: string;
  senderWorkerId?: string;
  senderRole: 'admin' | 'worker';
  senderName?: string;
  message: string;
  content?: string;
  createdAt: string;
}

export interface ChatTypingStatus {
  conversationId: string;
  userId: string;
  userRole: 'admin' | 'worker';
  isTyping: boolean;
  timestamp: number;
}

export interface ChatPresenceUser {
  userId: string;
  userRole: 'admin' | 'worker';
  userName: string;
  onlineAt: string;
}

// ==========================================
// Geofencing & Work Locations Types
// ==========================================

export type WorkplaceType =
  | 'Office'
  | 'Shop'
  | 'Factory'
  | 'Construction Site'
  | 'Client Location'
  | 'Warehouse'
  | 'Other';

export interface Workplace {
  id: string;
  businessCode: string;
  name: string;
  type: WorkplaceType;
  address: string;
  latitude: number; // -90 to 90
  longitude: number; // -180 to 180
  radius: number; // In metres (50 to 500, default 200)
  assignedWorkerIds: string[]; // empty array means all employees assigned
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GeofenceSettings {
  businessCode: string;
  enabled: boolean;
  outsideGeofenceAction: 'BLOCK' | 'ALLOW_WITH_WARNING' | 'REQUIRE_APPROVAL';
  clockOutPolicy: 'ENFORCE' | 'OPTIONAL' | 'STRICT_GEOFENCE' | 'NO_GEOFENCE';
  gpsUnavailableAction: 'BLOCK' | 'REQUIRE_APPROVAL' | 'ALLOW_OFFLINE' | 'ALLOW_WITH_WARNING';
  gpsAccuracyThreshold: number; // in metres (default 50)
  fieldEmployeesExempt: boolean;
  allowClientVisits: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export interface TemporaryWorkplaceAssignment {
  id: string;
  businessCode: string;
  workerId: string;
  workerName?: string;
  workplaceId: string;
  workplaceName?: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  purpose: string;
  notes?: string;
  clientName?: string;
  approvedBy: string;
  assignedBy?: string;
  createdAt: string;
}

export interface AttendanceLocationException {
  id: string;
  attendanceId?: string;
  businessCode: string;
  workerId: string;
  workerName: string;
  workplaceId?: string;
  workplaceName?: string;
  date: string;
  time: string;
  type: 'CHECK_IN' | 'CHECK_OUT';
  punchType?: 'CHECK_IN' | 'CHECK_OUT';
  latitude?: number;
  longitude?: number;
  measuredDistance: number; // in metres
  configuredRadius: number; // in metres
  gpsAccuracy: number; // in metres
  accuracy?: number;
  distanceMetres?: number;
  radiusMetres?: number;
  reason?: string;
  validationResult: 'OUTSIDE_RADIUS' | 'INSUFFICIENT_ACCURACY' | 'PERMISSION_DENIED' | 'LOCATION_UNAVAILABLE';
  exceptionReason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  isFieldDuty?: boolean;
  clientVisitPurpose?: string;
}

export interface GeofenceAuditEntry {
  id: string;
  businessCode: string;
  action: string;
  targetId?: string;
  targetName?: string;
  actor: string;
  details: string;
  timestamp: string;
}

// ==========================================
// Google Maps Platform Integration Types
// ==========================================

export interface GoogleMapsLocation {
  lat: number;
  lng: number;
  city?: string;
  address?: string;
}

export interface GoogleMapsApisConfig {
  mapsJs: boolean;
  places: boolean;
  geocoding: boolean;
  routes: boolean;
}

export interface GoogleMapsConfig {
  enabled: boolean;
  browserApiKey: string;
  serverApiKey?: string;
  maskedServerApiKey?: string;
  hasServerApiKey?: boolean;
  defaultLocation: GoogleMapsLocation;
  defaultZoom: number;
  mapTypeId: 'roadmap' | 'satellite' | 'hybrid' | 'terrain';
  mapId: string;
  enabledApis: GoogleMapsApisConfig;
  validationStatus: 'VALID' | 'INVALID' | 'UNTESTED';
  lastValidationError?: string;
  lastVerifiedAt?: string;
  updatedBy: string;
  updatedAt: string;
  version: number;
}

export interface GoogleMapsTestResult {
  success: boolean;
  timestamp: string;
  actor: string;
  results: {
    mapsJs: { status: 'OK' | 'ERROR' | 'SKIPPED'; message: string; latencyMs?: number };
    places: { status: 'OK' | 'ERROR' | 'SKIPPED'; message: string; latencyMs?: number };
    geocoding: { status: 'OK' | 'ERROR' | 'SKIPPED'; message: string; latencyMs?: number };
    routes: { status: 'OK' | 'ERROR' | 'SKIPPED'; message: string; latencyMs?: number };
  };
  overallStatus: 'VALID' | 'INVALID';
  message: string;
}


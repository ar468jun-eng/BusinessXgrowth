import { getAuthenticatedHeaders } from './supabaseClient';
import type { WiseCustomerInstructions } from './subscriptionService';

export interface OnDemandCatalogItem {
  code: string;
  label: string;
  category: 'Digital Solutions' | 'Remote Business Support';
  description: string;
}

export type ServiceRequestStatus =
  | 'submitted'
  | 'reviewing'
  | 'quotation_sent'
  | 'accepted'
  | 'rejected'
  | 'payment_pending'
  | 'paid'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface ServiceRequestItem {
  id: string;
  requestNumber: string;
  businessCode: string | null;
  leadId: string | null;
  requesterName: string;
  requesterEmail: string;
  requesterPhone: string | null;
  businessName: string | null;
  serviceType: string;
  title: string;
  description: string;
  desiredTimeline: string | null;
  preferredCurrency: string;
  status: ServiceRequestStatus;
  deliveryNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceQuotationItem {
  id: string;
  quotationNumber: string;
  serviceRequestId: string;
  businessCode: string | null;
  pricingModel: 'project' | 'hourly' | 'task' | 'recurring';
  scopeSummary: string;
  deliverables: string[];
  amount: number;
  currency: string;
  validUntil: string | null;
  status: 'sent' | 'accepted' | 'rejected' | 'expired' | 'superseded';
  sentBy: string;
  sentAt: string;
  customerResponseNote: string | null;
  respondedAt: string | null;
}

export interface ServiceInvoiceItem {
  id: string;
  invoiceNumber: string;
  paymentReference: string;
  serviceRequestId: string;
  quotationId: string;
  businessCode: string | null;
  businessName: string | null;
  customerEmail: string;
  amount: number;
  currency: string;
  status: 'unpaid' | 'pending_verification' | 'paid' | 'rejected' | 'cancelled';
  dueDate: string;
  paidAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface ServicePaymentItem {
  id: string;
  serviceInvoiceId: string;
  invoiceNumber: string;
  serviceRequestId: string;
  businessCode: string | null;
  businessName: string | null;
  amount: number;
  currency: string;
  paymentMethod: string;
  paymentReference: string;
  senderName: string | null;
  transferDate: string | null;
  proofUrl: string | null;
  proofNote: string | null;
  status: 'pending_verification' | 'approved' | 'rejected';
  submittedBy: string;
  submittedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
}

export interface BusinessServicesBundle {
  catalog: OnDemandCatalogItem[];
  requests: ServiceRequestItem[];
  quotations: ServiceQuotationItem[];
  invoices: ServiceInvoiceItem[];
  payments: ServicePaymentItem[];
  wiseInstructions: WiseCustomerInstructions;
}

function authJsonHeaders(): Record<string, string> {
  return getAuthenticatedHeaders({
    Accept: 'application/json',
    'Content-Type': 'application/json',
  });
}

export const onDemandServiceClient = {
  async getBusinessServices(businessCode: string): Promise<BusinessServicesBundle> {
    const cleanCode = (businessCode || '').toUpperCase().trim();
    const res = await fetch(`/api/business/services/${encodeURIComponent(cleanCode)}`, {
      headers: authJsonHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data?.success) {
      throw new Error(data?.error || 'Failed to load on-demand services.');
    }
    return {
      catalog: data.catalog || [],
      requests: data.requests || [],
      quotations: data.quotations || [],
      invoices: data.invoices || [],
      payments: data.payments || [],
      wiseInstructions: data.wiseInstructions,
    };
  },

  async createBusinessServiceRequest(
    businessCode: string,
    payload: {
      requesterName?: string;
      requesterEmail?: string;
      requesterPhone?: string;
      businessName?: string;
      serviceType: string;
      title: string;
      description: string;
      desiredTimeline?: string;
      preferredCurrency?: string;
    }
  ): Promise<{ request: ServiceRequestItem; message: string }> {
    const cleanCode = (businessCode || '').toUpperCase().trim();
    const res = await fetch(`/api/business/services/${encodeURIComponent(cleanCode)}/requests`, {
      method: 'POST',
      headers: authJsonHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data?.success) {
      throw new Error(data?.error || 'Failed to submit service request.');
    }
    return { request: data.request, message: data.message };
  },

  async respondToQuotation(
    businessCode: string,
    quotationId: string,
    decision: 'accept' | 'reject',
    note?: string
  ): Promise<{
    quotation: ServiceQuotationItem;
    request: ServiceRequestItem;
    invoice: ServiceInvoiceItem | null;
    message: string;
  }> {
    const cleanCode = (businessCode || '').toUpperCase().trim();
    const res = await fetch(
      `/api/business/services/${encodeURIComponent(cleanCode)}/quotations/${encodeURIComponent(quotationId)}/respond`,
      {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({ decision, note }),
      }
    );
    const data = await res.json();
    if (!res.ok || !data?.success) {
      throw new Error(data?.error || 'Failed to respond to quotation.');
    }
    return {
      quotation: data.quotation,
      request: data.request,
      invoice: data.invoice || null,
      message: data.message,
    };
  },

  async submitServicePaymentProof(
    businessCode: string,
    invoiceId: string,
    payload: {
      paymentReference: string;
      paymentMethod?: string;
      senderName?: string;
      transferDate?: string;
      proofUrl?: string;
      proofNote?: string;
    }
  ): Promise<{ payment: ServicePaymentItem; invoice: ServiceInvoiceItem; message: string }> {
    const cleanCode = (businessCode || '').toUpperCase().trim();
    const res = await fetch(
      `/api/business/services/${encodeURIComponent(cleanCode)}/invoices/${encodeURIComponent(invoiceId)}/payments`,
      {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify(payload),
      }
    );
    const data = await res.json();
    if (!res.ok || !data?.success) {
      throw new Error(data?.error || 'Failed to submit service payment proof.');
    }
    return {
      payment: data.payment,
      invoice: data.invoice,
      message: data.message,
    };
  },
};

export default onDemandServiceClient;

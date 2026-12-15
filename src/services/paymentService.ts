import { supabase, getLocalData, setLocalData, INITIAL_PAYMENTS, INITIAL_WORKERS, CONFIG } from './supabaseClient';
import { Payment } from '../types';
import { syncService } from './syncService';

export const paymentService = {
  // Get All Payments (Optionally filtered by Business Code)
  async getAll(businessCode?: string): Promise<Payment[]> {
    if (businessCode) {
      return this.getByBusiness(businessCode);
    }
    if (supabase) {
      const { data, error } = await supabase
        .from('payments')
        .select('*');
      if (error) throw error;
      return data.map(d => ({
        id: d.id,
        workerId: d.worker_id,
        periodName: d.period_name,
        periodRange: d.period_range,
        payDate: d.pay_date,
        netPay: d.net_pay,
        baseSalary: d.base_salary,
        bonus: d.bonus,
        advances: d.advances,
        deductions: d.deductions,
        status: d.status
      }));
    } else {
      return getLocalData<Payment[]>('payments', INITIAL_PAYMENTS);
    }
  },

  // Get Payments strictly belonging to a Business
  async getByBusiness(businessCode: string): Promise<Payment[]> {
    if (!businessCode) return [];
    if (supabase) {
      const { data: workers, error: workersErr } = await supabase
        .from('workers')
        .select('id')
        .eq('business_code', businessCode);
      if (workersErr) throw workersErr;
      if (!workers || workers.length === 0) return [];

      const workerIds = workers.map(w => w.id);
      const { data, error } = await supabase
        .from('payments')
        .select('*')
        .in('worker_id', workerIds);
      if (error) throw error;

      return (data || []).map(d => ({
        id: d.id,
        workerId: d.worker_id,
        periodName: d.period_name,
        periodRange: d.period_range,
        payDate: d.pay_date,
        netPay: d.net_pay,
        baseSalary: d.base_salary,
        bonus: d.bonus,
        advances: d.advances,
        deductions: d.deductions,
        status: d.status
      }));
    } else {
      const workers = getLocalData<any[]>('workers', INITIAL_WORKERS);
      const bWorkerIds = workers
        .filter(w => w.businessCode && w.businessCode.toUpperCase() === businessCode.toUpperCase())
        .map(w => w.id);
      const list = getLocalData<Payment[]>('payments', INITIAL_PAYMENTS);
      return list.filter(p => bWorkerIds.includes(p.workerId));
    }
  },

  // Get Payments by Worker
  async getByWorker(workerId: string): Promise<Payment[]> {
    if (supabase) {
      const { data, error } = await supabase
        .from('payments')
        .select('*')
        .eq('worker_id', workerId);
      if (error) throw error;
      return data.map(d => ({
        id: d.id,
        workerId: d.worker_id,
        periodName: d.period_name,
        periodRange: d.period_range,
        payDate: d.pay_date,
        netPay: d.net_pay,
        baseSalary: d.base_salary,
        bonus: d.bonus,
        advances: d.advances,
        deductions: d.deductions,
        status: d.status
      }));
    } else {
      const list = getLocalData<Payment[]>('payments', INITIAL_PAYMENTS);
      return list.filter(p => p.workerId === workerId);
    }
  },

  // Save/Process a Payment
  async savePayment(payment: Omit<Payment, 'id'>): Promise<Payment> {
    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      const newPay: Payment = { ...payment, id: `pay-${Date.now()}` };
      const dbData = {
        id: newPay.id,
        worker_id: newPay.workerId,
        period_name: newPay.periodName,
        period_range: newPay.periodRange,
        pay_date: newPay.payDate,
        net_pay: newPay.netPay,
        base_salary: newPay.baseSalary,
        bonus: newPay.bonus,
        advances: newPay.advances,
        deductions: newPay.deductions,
        status: newPay.status
      };
      const { error } = await supabase.from('payments').upsert([dbData]);
      if (error) {
        console.error('[paymentService] Direct Supabase savePayment failed:', error);
        throw error;
      }
      return newPay;
    }

    const list = getLocalData<Payment[]>('payments', INITIAL_PAYMENTS);
    const newPay: Payment = { ...payment, id: `pay-${Date.now()}` };
    list.push(newPay);
    setLocalData('payments', list);

    syncService.queueChange('payments', 'upsert', newPay);
    return newPay;
  }
};

export default paymentService;

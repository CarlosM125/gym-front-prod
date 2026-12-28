import { create } from 'zustand';
import { apiClient, ApiResponse } from '../api/client';

// Customer = gym member/client
export interface Customer {
    id: number;
    fullName: string;
    documentId: string;
    email: string;
    phone?: string;
    birthDate?: string;
    pinZkteco: number;
    profileImageUrl?: string;
    faceDescriptor?: string;
    hasFaceDescriptor?: boolean;
    status: string;
    homeBranchId: number | null;
    homeBranchName?: string;
    createdAt?: string;
    currentPlanName?: string;
    currentStartDate?: string;
    currentEndDate?: string;
    currentMaxEntries?: number | null;
    currentEntriesUsed?: number | null;
    currentEntriesRemaining?: number | null;
    membershipStatus?: string;
    consentGiven?: boolean;
    consentGivenAt?: string;
    biometricConsentGiven?: boolean;
    biometricConsentAt?: string;
    privacyPolicyVersion?: string;
    legalRepresentativeName?: string;
    legalRepresentativeDoc?: string;
    legalRepresentativeConsent?: boolean;
}

export interface PageData<T> {
    content: T[];
    totalElements: number;
    totalPages: number;
    size: number;
    number: number;
}

interface CustomerState {
    customers: Customer[];
    pagedCustomers: PageData<Customer> | null;
    isLoading: boolean;
    error: string | null;
    registerCustomer: (data: Partial<Customer>) => Promise<Customer | null>;
    fetchCustomers: () => Promise<void>;
    fetchCustomersPaged: (page: number, size: number, search?: string, filterStatus?: string) => Promise<void>;
    fetchCustomerByDocId: (docId: string) => Promise<Customer | null>;
    updateCustomer: (id: number, data: Partial<Customer>) => Promise<boolean>;
    revokeBiometrics: (id: number) => Promise<Customer | null>;
    exportCustomerData: (id: number) => Promise<any | null>;
}

export const useCustomerStore = create<CustomerState>((set, get) => ({
    customers: [],
    pagedCustomers: null,
    isLoading: false,
    error: null,

    fetchCustomers: async () => {
        set({ isLoading: true, error: null });
        try {
            const response = await apiClient.get<ApiResponse<Customer[]>>('/customers');
            if (response.data.success) {
                set({ customers: response.data.data, isLoading: false });
            } else {
                set({ error: response.data.message, isLoading: false });
            }
        } catch (error: any) {
            set({ error: error.response?.data?.message || 'Error fetching customers', isLoading: false });
        }
    },

    fetchCustomersPaged: async (page: number, size: number, search?: string, filterStatus?: string) => {
        set({ isLoading: true, error: null });
        try {
            const params = new URLSearchParams({
                page: page.toString(),
                size: size.toString(),
            });
            if (search) params.append('search', search);
            if (filterStatus) params.append('filterStatus', filterStatus);

            const response = await apiClient.get<ApiResponse<PageData<Customer>>>(`/customers/paged?${params.toString()}`);
            if (response.data.success) {
                set({ pagedCustomers: response.data.data, isLoading: false });
            } else {
                set({ error: response.data.message, isLoading: false });
            }
        } catch (error: any) {
            set({ error: error.response?.data?.message || 'Error fetching paginated customers', isLoading: false });
        }
    },

    fetchCustomerByDocId: async (docId: string) => {
        try {
            const response = await apiClient.get<ApiResponse<Customer>>(`/customers/by-document/${docId}`);
            if (response.data.success) return response.data.data;
            return null;
        } catch (e) {
            return null;
        }
    },

    registerCustomer: async (data: Partial<Customer>) => {
        set({ isLoading: true, error: null });
        try {
            const response = await apiClient.post<ApiResponse<Customer>>('/customers', data);
            if (response.data.success) {
                set({ customers: [...get().customers, response.data.data], isLoading: false });
                return response.data.data;
            } else {
                set({ error: response.data.message, isLoading: false });
                return null;
            }
        } catch (error: any) {
            set({ error: error.response?.data?.message || 'Error registering customer', isLoading: false });
            return null;
        }
    },

    updateCustomer: async (id: number, data: Partial<Customer>) => {
        set({ isLoading: true, error: null });
        try {
            const response = await apiClient.put<ApiResponse<Customer>>(`/customers/${id}`, data);
            if (response.data.success) {
                // Update in local state
                const updatedCustomer = response.data.data;
                set(state => ({
                    customers: state.customers.map(c => c.id === id ? updatedCustomer : c),
                    isLoading: false
                }));
                return true;
            } else {
                set({ error: response.data.message, isLoading: false });
                return false;
            }
        } catch (error: any) {
            set({ error: error.response?.data?.message || 'Error updating customer', isLoading: false });
            return false;
        }
    },

    revokeBiometrics: async (id: number) => {
        set({ isLoading: true, error: null });
        try {
            const response = await apiClient.delete<ApiResponse<Customer>>(`/customers/${id}/biometrics`);
            if (response.data.success) {
                const updatedCustomer = response.data.data;
                set(state => ({
                    customers: state.customers.map(c => c.id === id ? updatedCustomer : c),
                    isLoading: false
                }));
                return updatedCustomer;
            } else {
                set({ error: response.data.message, isLoading: false });
                return null;
            }
        } catch (error: any) {
            set({ error: error.response?.data?.message || 'Error revocando datos biométricos', isLoading: false });
            return null;
        }
    },

    exportCustomerData: async (id: number) => {
        try {
            const response = await apiClient.get<ApiResponse<any>>(`/customers/${id}/export`);
            if (response.data.success) {
                return response.data.data;
            }
            return null;
        } catch (error: any) {
            set({ error: error.response?.data?.message || 'Error exportando datos del cliente' });
            return null;
        }
    }
}));

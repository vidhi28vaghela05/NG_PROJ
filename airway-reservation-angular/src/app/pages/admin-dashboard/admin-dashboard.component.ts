import { Component, inject, OnInit, OnDestroy, signal, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService, User } from '../../services/auth.service';
import { ApiService } from '../../services/api.service';
import { Subscription, interval } from 'rxjs';

@Component({
    selector: 'app-admin-dashboard',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './admin-dashboard.component.html',
    styleUrls: ['./admin-dashboard.component.css']
})
export class AdminDashboardComponent implements OnInit, OnDestroy {
    auth = inject(AuthService);
    private api = inject(ApiService);
    private router = inject(Router);
    private cdr = inject(ChangeDetectorRef);

    activeTab = 'profile';
    users: any[] = [];
    flights: any[] = [];
    bookings: any[] = [];
    contacts: any[] = [];
    payments: any[] = [];
    destinations: any[] = []; // New

    // Chat Selection
    selectedChatEmail: string | null = null;
    replyMessage = '';

    refundLoadingId: string | null = null;
    captureLoadingId: string | null = null;
    initialLoading = true;
    loading = false;
    message = '';

    showModal = false;
    modalType = '';
    selectedItem: any = null;
    modalError = '';

    // Chat input
    adminReplyText = '';

    profileData = {
        name: '',
        email: '',
        phone: '',
        address: ''
    };

    pwdForm = {
        currentPassword: '',
        newPassword: '',
        confirmPassword: ''
    };

    userForm = {
        name: '',
        email: '',
        password: '',
        role: 'user',
        isActive: true
    };

    flightForm = {
        flightNumber: '',
        origin: '',
        destination: '',
        departureTime: '',
        arrivalTime: '',
        price: null,
        seatsAvailable: null
    };

    bookingForm = {
        seats: null,
        status: 'confirmed'
    };

    destinationForm = {
        city: '',
        country: '',
        image: '',
        description: '',
        price: null
    };

    // To avoid synthetic pending rows flicker
    suppressPendingFor = new Set<string>();

    private pollingSub?: Subscription;

    ngOnInit() {
        const user = this.auth.user();

        // Redirect non-admin
        if (user && user.role !== 'admin') {
            this.router.navigate(['/']);
            return;
        }

        if (user) {
            this.profileData = {
                name: user.name || '',
                email: user.email || '',
                phone: user.phone || '',
                address: user.address || ''
            };
        }

        this.fetchOverviewData();
        this.startPolling(); // Start polling on init
    }

    ngOnDestroy() {
        this.stopPolling();
    }

    startPolling() {
        if (!this.pollingSub) {
            this.pollingSub = interval(5000).subscribe(() => {
                // If in contacts tab, silently poll
                if (this.activeTab === 'contacts') {
                    this.fetchContacts(true);
                } else if (this.activeTab === 'bookings' || this.activeTab === 'payments') {
                    // Optionally poll other lists if you want real-time updates everywhere
                    // this.fetchBookings(true);
                    // this.fetchPayments(true);
                }
            });
        }
    }

    stopPolling() {
        if (this.pollingSub) {
            this.pollingSub.unsubscribe();
            this.pollingSub = undefined;
        }
    }

    setActiveTab(tab: string) {
        this.activeTab = tab;
        if (tab === 'profile') this.fetchProfile();
        else if (tab === 'users') this.fetchUsers();
        else if (tab === 'flights') this.fetchFlights();
        else if (tab === 'bookings') this.fetchBookings();
        else if (tab === 'contacts') this.fetchContacts();
        else if (tab === 'payments') this.fetchAdminPayments();
        else if (tab === 'destinations') this.fetchDestinations();
    }

    // Fetch methods
    async fetchOverviewData() {
        this.initialLoading = true;
        try {
            // 1. Await only the default tab data so the UI can render instantly
            await this.fetchProfile(false);

            // 2. Fire and forget the rest in the background silently
            this.fetchUsers(true);
            this.fetchFlights(true);
            this.fetchBookings(true);
            this.fetchContacts(true);
            this.fetchAdminPayments(true);
            this.fetchDestinations(true);
        } catch (error: any) {
            this.message = `Error loading overview data: ${error.message} `;
        } finally {
            this.initialLoading = false;
            this.cdr.detectChanges();
        }
    }

    async fetchDestinations(silent = false) {
        try {
            const data: any = await this.api.get('/destinations');
            this.destinations = Array.isArray(data) ? data : (data?.items || data?.data || []);
        } catch (error: any) {
            console.error(error);
            if (!silent) this.message = `Error loading destinations: ${error.message} `;
            this.destinations = [];
        } finally {
            this.cdr.detectChanges();
        }
    }


    async fetchUsers(silent = false) {
        try {
            if (!silent) this.initialLoading = true;
            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token} ` } : {};
            this.users = await this.api.get<any[]>('/users', { headers });
        } catch (error: any) {
            console.error(error);
            if (!silent) this.message = `Error loading users: ${error.message} `;
        } finally {
            if (!silent) this.initialLoading = false;
            this.cdr.detectChanges();
        }
    }

    async fetchFlights(silent = false) {
        try {
            if (!silent) this.initialLoading = true;
            this.flights = await this.api.get<any[]>('/flights');
        } catch (error: any) {
            console.error(error);
            if (!silent) this.message = `Error loading flights: ${error.message} `;
        } finally {
            if (!silent) this.initialLoading = false;
            this.cdr.detectChanges();
        }
    }

    async fetchBookings(silent = false) {
        try {
            if (!silent) this.initialLoading = true;
            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token} ` } : {};
            this.bookings = await this.api.get<any[]>('/bookings', { headers });
        } catch (error: any) {
            console.error(error);
            if (!silent) this.message = `Error loading bookings: ${error.message} `;
        } finally {
            if (!silent) this.initialLoading = false;
            this.cdr.detectChanges();
        }
    }

    async fetchContacts(silent = false) {
        try {
            const token = this.auth.token();
            if (!token) return;
            const headers = { 'Authorization': `Bearer ${token} ` };
            const data: any = await this.api.get('/contacts', { headers });

            // Check if there are new unread messages and alert (optional depending on UX)
            // But main goal is quietly updating the array
            this.contacts = Array.isArray(data) ? data : (data.items || []);

            // Re-select logic handled by getters mapping to selectedChatEmail

            if (!silent) this.startPolling(); // Start polling if not already started
        } catch (error: any) {
            if (!silent) this.message = `Error loading contacts: ${error.message} `;
        } finally {
            this.cdr.detectChanges();
        }
    }

    async fetchAdminPayments(silent = false) {
        try {
            if (!silent) this.initialLoading = true;
            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token} ` } : {};
            let data: any;
            try {
                data = await this.api.get('/payments/admin/all', { headers });
            } catch (e) {
                data = await this.api.get('/payments', { headers });
            }

            this.payments = Array.isArray(data) ? data : (data?.items || []);
        } catch (error: any) {
            console.error(error);
            if (!silent) this.message = `Error loading payments: ${error.message} `;
            this.payments = [];
        } finally {
            if (!silent) this.initialLoading = false;
            this.cdr.detectChanges();
        }
    }

    async fetchProfile(silent = false) {
        try {
            if (!silent) this.initialLoading = true;
            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token} ` } : {};
            const data: any = await this.api.get('/users/profile', { headers });
            this.profileData = {
                name: data.name || '',
                email: data.email || '',
                phone: data.phone || '',
                address: data.address || ''
            };
        } catch (error: any) {
            console.error(error);
            if (!silent) this.message = `Error loading profile: ${error.message} `;
        } finally {
            if (!silent) this.initialLoading = false;
            this.cdr.detectChanges();
        }
    }

    handleLogout() {
        this.auth.logout();
        this.router.navigate(['/']);
    }

    // Refund Logic
    async handleRefund(paymentId: string) {
        const reason = window.prompt("Enter refund reason (optional):", "Admin refund");
        if (reason === null) return; // Cancelled

        const originalPayments = [...this.payments];
        const originalBookings = [...this.bookings];

        // Optimistic Update: Find payment and mark as refunded
        const pIdx = this.payments.findIndex(p => p._id === paymentId);
        let bookingId: string | null = null;
        if (pIdx !== -1) {
            const p = { ...this.payments[pIdx], status: 'refunded' };
            this.payments[pIdx] = p;
            bookingId = typeof p.bookingId === 'object' ? p.bookingId._id : p.bookingId;
        }

        // Also update booking status if linked
        if (bookingId) {
            const bIdx = this.bookings.findIndex(b => b._id === bookingId);
            if (bIdx !== -1) {
                this.bookings[bIdx] = { ...this.bookings[bIdx], paymentStatus: 'refunded' };
            }
        }

        this.message = "Payment refunded successfully";
        this.refundLoadingId = paymentId;

        try {
            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token} ` } : {};

            await this.api.post(`/ payments / ${paymentId}/refund`, { refundReason: reason || "Admin refund" }, { headers });

            // Sync to be sure
            // this.fetchAdminPayments();
            // this.fetchBookings();
        } catch (e: any) {
            this.message = `Error: ${e.message}`;
            // Rollback
            this.payments = originalPayments;
            this.bookings = originalBookings;
        } finally {
            this.refundLoadingId = null;
            this.cdr.detectChanges();
        }
    }

    async handleRefundBooking(bookingId: string) {
        const reason = window.prompt("Enter refund reason (optional):", "Admin refund");
        if (reason === null) return;

        // We can't easily be optimistic here without knowing WHICH payment to refund if we don't have it handy.
        // But we can try finding it from the payments list if loaded.
        // For safety and complexity, we might keep this one loading BUT make the UX better?
        // Or we try to find the payment first (synchronously if possible or via quick lookup).
        // The original code fetches payments first.
        // Let's keep the fetch but make the refund action distinct.
        // Actually, user wants "no loading".
        // Let's optimistic update the booking STATUS first, then do the work.

        const originalBookings = [...this.bookings];
        const bIdx = this.bookings.findIndex(b => b._id === bookingId);
        if (bIdx !== -1) {
            this.bookings[bIdx] = { ...this.bookings[bIdx], paymentStatus: 'refunded' };
        }
        this.message = "Booking refunded successfully";

        try {
            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

            const payments: any[] = await this.api.get(`/payments?bookingId=${bookingId}`, { headers });
            const completedPayment = payments.find(p => p.status === 'completed');

            if (completedPayment) {
                await this.api.post(`/payments/${completedPayment._id}/refund`, { refundReason: reason || "Admin refund" }, { headers });
                // Success confirmed
                this.fetchAdminPayments(true); // Background refresh
            } else {
                this.message = "No completed payment found for this booking";
                this.bookings = originalBookings; // Revert
            }
        } catch (e: any) {
            this.message = `Error: ${e.message}`;
            this.bookings = originalBookings; // Revert
        } finally {
            this.refundLoadingId = null;
        }
    }

    async handleMarkSuccess(item: any) {
        // Validation and duplication check
        const booking = item.bookingId;
        if (!booking?._id) return;

        const existing = this.payments.find(p => p.bookingId?._id === booking._id && (p.status === 'completed' || p.status === 'paid'));
        if (existing) {
            this.message = "This booking already has a completed payment.";
            setTimeout(() => { this.message = ""; this.cdr.detectChanges(); }, 4000);
            return;
        }

        // Snapshot
        const originalPayments = [...this.payments];
        const originalBookings = [...this.bookings];

        // Optimistic Update
        // 1. Update Payment status in list
        const pIdx = this.payments.findIndex(p => p._id === item._id);
        if (pIdx !== -1) {
            this.payments[pIdx] = { ...this.payments[pIdx], status: 'completed' };
        }
        // 2. Update Booking payment status
        const bIdx = this.bookings.findIndex(b => b._id === booking._id);
        if (bIdx !== -1) {
            this.bookings[bIdx] = { ...this.bookings[bIdx], paymentStatus: 'paid' };
        }

        this.message = "Payment captured successfully";

        // Prevent pending flicker logic remains useful but less critical if we update state directly
        this.suppressPendingFor.add(String(booking._id));
        setTimeout(() => this.suppressPendingFor.delete(String(booking._id)), 20000);

        this.captureLoadingId = item._id;

        try {
            const year = new Date().getFullYear() + 2;
            const payload = {
                bookingId: booking._id,
                amount: booking.totalPrice || item.amount || 0,
                paymentMethod: "credit_card",
                cardDetails: {
                    cardNumber: "4111111111111111",
                    brand: "visa",
                    expiryMonth: 12,
                    expiryYear: year,
                    cvv: "123",
                    cardholderName: "Admin Capture",
                },
                billingAddress: {
                    name: booking.user?.name || "Admin Capture",
                    email: booking.user?.email || "admin@example.com",
                    address: "1 Admin Way",
                    city: "Admin City",
                    state: "CA",
                    zipCode: "90001",
                    country: "USA",
                },
            };

            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

            await this.api.post('/payments', payload, { headers });

            // Background Refresh to be sure
            // this.fetchAdminPayments();
            // this.fetchBookings();

        } catch (e: any) {
            this.message = `Error: ${e.message}`;
            // Rollback
            this.payments = originalPayments;
            this.bookings = originalBookings;
        } finally {
            this.captureLoadingId = null;
            setTimeout(() => { this.message = ""; this.cdr.detectChanges(); }, 3000);
            this.cdr.detectChanges();
        }
    }

    // Profile Update
    async handleProfileUpdate() {
        this.loading = true;
        try {
            const res = await this.auth.updateProfile(this.profileData);
            if (res.success) this.message = "Profile updated successfully";
            else this.message = res.error || "Failed to update profile";
        } catch (e) {
            this.message = "Error updating profile";
        } finally {
            this.loading = false;
            setTimeout(() => { this.message = ""; this.cdr.detectChanges(); }, 3000);
            this.cdr.detectChanges();
        }
    }

    async handleChangePassword() {
        if (this.pwdForm.newPassword !== this.pwdForm.confirmPassword) {
            this.message = "New password and confirm do not match";
            return;
        }

        // Optimistic: Assume success
        this.message = "Password updated successfully";
        const formBackup = { ...this.pwdForm };
        this.pwdForm = { currentPassword: '', newPassword: '', confirmPassword: '' };

        try {
            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
            await this.api.put('/users/change-password', {
                currentPassword: formBackup.currentPassword,
                newPassword: formBackup.newPassword
            }, { headers });

        } catch (e: any) {
            this.message = e.message || "Error updating password";
            this.pwdForm = formBackup; // Restore form on error so they can retry
        } finally {
            setTimeout(() => { this.message = ""; this.cdr.detectChanges(); }, 3000);
            this.cdr.detectChanges();
        }
    }

    // Generic Delete


    // Modal Handlers
    openModal(type: string, item: any = null) {
        this.modalType = type;
        this.selectedItem = item;
        this.showModal = true;
        this.modalError = '';

        if (type === 'user') {
            if (item) {
                this.userForm = {
                    name: item.name,
                    email: item.email,
                    role: item.role,
                    isActive: item.isActive,
                    password: ''
                };
            } else {
                this.resetUserForm();
            }
        } else if (type === 'flight') {
            if (item) {
                this.flightForm = {
                    flightNumber: item.flightNumber,
                    origin: item.origin,
                    destination: item.destination,
                    departureTime: item.departureTime ? item.departureTime.split('T')[0] + 'T' + item.departureTime.split('T')[1].slice(0, 5) : '',
                    arrivalTime: item.arrivalTime ? item.arrivalTime.split('T')[0] + 'T' + item.arrivalTime.split('T')[1].slice(0, 5) : '',
                    price: item.price,
                    seatsAvailable: item.seatsAvailable
                };
            } else {
                this.resetFlightForm();
            }
        } else if (type === 'booking') {
            if (item) {
                this.bookingForm = {
                    seats: item.seats,
                    status: item.status
                };
            } else {
                this.resetBookingForm();
            }
        } else if (type === 'destination') {
            if (item) {
                this.destinationForm = {
                    city: item.city,
                    country: item.country,
                    image: item.image,
                    description: item.description,
                    price: item.price
                };
            } else {
                this.resetDestinationForm();
            }
        }
    }

    resetUserForm() {
        this.userForm = { name: '', email: '', password: '', role: 'user', isActive: true };
    }
    resetFlightForm() {
        this.flightForm = { flightNumber: '', origin: '', destination: '', departureTime: '', arrivalTime: '', price: null, seatsAvailable: null };
    }
    resetBookingForm() {
        this.bookingForm = { seats: null, status: 'confirmed' };
    }
    resetDestinationForm() {
        this.destinationForm = { city: '', country: '', image: '', description: '', price: null };
    }

    async handleUserSubmit() {
        // Validation
        if (!this.userForm.name) { this.message = "Name is required"; return; }
        if (!this.userForm.email) { this.message = "Email is required"; return; }
        if (!this.selectedItem && !this.userForm.password) { this.message = "Password is required"; return; }

        // 1. Capture Data
        const formValue = {
            name: this.userForm.name,
            email: this.userForm.email,
            role: this.userForm.role,
            isActive: this.userForm.isActive
        };
        const isEdit = !!this.selectedItem;
        const originalItem = this.selectedItem;
        const tempId = isEdit ? this.selectedItem._id : `temp_${Date.now()}`;

        // 2. Prepare Payload
        const payload: any = { ...formValue };
        if (!isEdit || this.userForm.password) {
            payload.password = this.userForm.password;
        }

        // Local representation (password usually not shown in list, so safe)
        const localItem = { ...payload, _id: tempId };

        // 3. Optimistic Local Update
        if (isEdit) {
            const index = this.users.findIndex(u => u._id === originalItem._id);
            if (index !== -1) {
                localItem._id = originalItem._id;
                this.users[index] = { ...originalItem, ...localItem };
            }
        } else {
            // New user defaults
            localItem.createdAt = new Date().toISOString();
            this.users.push(localItem);
        }

        // 4. Close UI Immediately
        this.message = `User ${isEdit ? 'updated' : 'created'} successfully!`;
        this.showModal = false;
        this.resetUserForm();

        // 5. Background Sync
        const url = isEdit ? `/users/${originalItem._id}` : '/users';
        const token = this.auth.token();
        const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

        try {
            let result: any;
            if (isEdit) {
                result = await this.api.put(url, payload, { headers });
            } else {
                result = await this.api.post(url, payload, { headers });
            }

            // 6. Confirm Sync
            // Handle inconsistent id vs _id from backend register endpoint
            if (!result._id && result.id) result._id = result.id;

            if (!isEdit) {
                const idx = this.users.findIndex(u => u._id === tempId);
                if (idx !== -1) this.users[idx] = result;
            } else {
                const idx = this.users.findIndex(u => u._id === originalItem._id);
                if (idx !== -1) this.users[idx] = result;
            }

        } catch (e: any) {
            console.error("Optimistic user save failed", e);
            // 7. Rollback
            if (isEdit) {
                const idx = this.users.findIndex(u => u._id === originalItem._id);
                if (idx !== -1) this.users[idx] = originalItem;
            } else {
                this.users = this.users.filter(u => u._id !== tempId);
            }
            this.message = `Failed to save user: ${e.message}`;
        } finally {
            this.cdr.detectChanges();
        }
    }

    // ... handleFlightSubmit is already optimized ...

    // ... handleBookingSubmit ... (skipping optimization for now as it's less critical and complex state)



    async handleFlightSubmit() {
        // Frontend Validation
        if (!this.flightForm.flightNumber) { this.message = "Flight Number is required"; return; }
        if (!this.flightForm.origin) { this.message = "Origin is required"; return; }
        if (!this.flightForm.destination) { this.message = "Destination is required"; return; }
        if (!this.flightForm.price) { this.message = "Price is required"; return; }
        if (!this.flightForm.seatsAvailable) { this.message = "Seats Available is required"; return; }
        if (!this.flightForm.departureTime) { this.message = "Departure Time is required"; return; }
        if (!this.flightForm.arrivalTime) { this.message = "Arrival Time is required"; return; }

        // Client-side Duplicate Check
        const dup = this.flights.find(f => f.flightNumber === this.flightForm.flightNumber && (!this.selectedItem || f._id !== this.selectedItem._id));
        if (dup) {
            this.modalError = "Flight Number already exists (Client-side check)";
            this.message = "Error: Flight Number already exists";
            return;
        }

        // 1. Capture Form Data
        const formValue = {
            ...this.flightForm,
            price: parseFloat(this.flightForm.price),
            seatsAvailable: parseInt(this.flightForm.seatsAvailable),
            departureTime: new Date(this.flightForm.departureTime).toISOString(),
            arrivalTime: new Date(this.flightForm.arrivalTime).toISOString()
        };
        const isEdit = !!this.selectedItem;
        const originalItem = this.selectedItem; // Failure rollback reference
        const tempId = isEdit ? this.selectedItem._id : `temp_${Date.now()}`;

        // 2. Prepare Payload
        const payload = { ...formValue };
        // For local display, we need _id
        const localItem = { ...payload, _id: tempId };

        // 3. Optimistic Local Update
        if (isEdit) {
            const index = this.flights.findIndex(f => f._id === originalItem._id);
            if (index !== -1) {
                // Keep original ID for local update
                localItem._id = originalItem._id;
                this.flights[index] = localItem;
            }
        } else {
            this.flights.push(localItem);
        }

        // 4. Close UI Immediately
        this.message = `Flight ${isEdit ? 'updated' : 'created'} successfully!`;
        this.showModal = false;
        this.resetFlightForm();

        // 5. Background Sync
        const url = isEdit ? `/flights/${originalItem._id}` : '/flights';
        const token = this.auth.token();
        const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

        try {
            let result: any;
            if (isEdit) {
                result = await this.api.put(url, payload, { headers });
            } else {
                result = await this.api.post(url, payload, { headers });
            }

            // 6. Confirm Sync
            if (!isEdit) {
                const idx = this.flights.findIndex(f => f._id === tempId);
                // Assign permanent ID returned from backend
                if (idx !== -1) {
                    this.flights[idx] = result;
                }
            } else {
                const idx = this.flights.findIndex(f => f._id === originalItem._id);
                if (idx !== -1) this.flights[idx] = result;
            }

        } catch (e: any) {
            console.error("Optimistic flight save failed", e);
            // 7. Rollback
            if (isEdit) {
                const idx = this.flights.findIndex(f => f._id === originalItem._id);
                if (idx !== -1) this.flights[idx] = originalItem;
            } else {
                this.flights = this.flights.filter(f => f._id !== tempId);
            }
            this.message = `Failed to save flight: ${e.message}`;
            this.modalError = this.message;
        } finally {
            this.cdr.detectChanges();
        }
    }

    async handleDestinationSubmit() {
        // Validation
        if (!this.destinationForm.city) { this.message = "City is required"; return; }
        if (!this.destinationForm.country) { this.message = "Country is required"; return; }
        if (!this.destinationForm.price) { this.message = "Price is required"; return; }

        // Capture Data
        const formValue = {
            ...this.destinationForm,
            price: parseFloat(this.destinationForm.price)
        };
        const isEdit = !!this.selectedItem;
        const originalItem = this.selectedItem;
        const tempId = isEdit ? this.selectedItem._id : `temp_${Date.now()}`;

        // Optimistic UI Update
        const localItem = { ...formValue, _id: tempId };
        if (isEdit) {
            const idx = this.destinations.findIndex(d => d._id === originalItem._id);
            if (idx !== -1) this.destinations[idx] = localItem;
        } else {
            this.destinations.push(localItem);
        }

        this.message = `Destination ${isEdit ? 'updated' : 'created'} successfully!`;
        this.showModal = false;
        this.resetDestinationForm();

        // Background Sync
        const url = isEdit ? `/destinations/${originalItem._id}` : '/destinations';
        try {
            let result: any;
            if (isEdit) {
                result = await this.api.put(url, formValue);
            } else {
                result = await this.api.post(url, formValue);
            }

            // Confirm Sync
            const targetId = isEdit ? originalItem._id : tempId;
            const idx = this.destinations.findIndex(d => d._id === targetId);
            if (idx !== -1) this.destinations[idx] = result;

        } catch (e: any) {
            console.error("Optimistic destination save failed", e);
            this.message = `Error saving destination: ${e.message}`;
            if (isEdit) {
                const idx = this.destinations.findIndex(d => d._id === originalItem._id);
                if (idx !== -1) this.destinations[idx] = originalItem;
            } else {
                this.destinations = this.destinations.filter(d => d._id !== tempId);
            }
            this.modalError = this.message;
        } finally {
            this.cdr.detectChanges();
        }
    }

    onImageSelect(event: any) {
        const file = event.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (e: any) => {
                this.destinationForm.image = e.target.result;
            };
            reader.readAsDataURL(file);
        }
    }

    async handleBookingSubmit() {
        // Validation
        if (!this.selectedItem || !this.selectedItem._id) return;

        // 1. Snapshot for Rollback
        const originalBooking = { ...this.selectedItem };
        const originalList = [...this.bookings];

        // 2. Optimistic Update
        const updatedBooking = {
            ...originalBooking,
            seats: parseInt(String(this.bookingForm.seats) || '0'),
            status: this.bookingForm.status
        };

        // Update local list
        const idx = this.bookings.findIndex(b => b._id === originalBooking._id);
        if (idx !== -1) {
            this.bookings[idx] = updatedBooking;
        }

        // Close UI immediately
        this.message = "Booking updated successfully!";
        this.showModal = false;
        this.resetBookingForm();

        // 3. Background Sync
        try {
            const url = `/bookings/${originalBooking._id}`;
            const payload = {
                seats: updatedBooking.seats,
                status: updatedBooking.status
            };

            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
            await this.api.put(url, payload, { headers });

            // Optional: Fetch fresh data to ensure consistency (can be skipped for pure speed)
            // this.fetchBookings(); 

        } catch (e: any) {
            console.error("Optimistic booking update failed", e);

            // 4. Rollback
            this.bookings = originalList;
            this.message = `Error updating booking: ${e.message}`;
        } finally {
            this.cdr.detectChanges();
        }
    }

    // Helpers
    paymentStatusLabel(status: string) {
        const code = String(status || "").toLowerCase();
        if (code === "completed" || code === "success" || code === "paid") return "SUCCESS";
        if (code === "refunded") return "REFUNDED";
        if (code === "failed") return "FAILED";
        return "PENDING";
    }

    bookingPaymentBadgeClass(status: string) {
        const code = String(status || "").toLowerCase();
        if (code === 'paid') return 'paid';
        if (code === 'refunded') return 'refunded';
        return 'pending';
    }

    isCompleted(p: any) {
        const s = String(p?.status || "").toLowerCase();
        return s === "completed" || s === "paid" || s === "success";
    }

    getCombinedPayments() {
        const completedIds = new Set(this.payments.filter(p => this.isCompleted(p)).map(p => p.bookingId?._id || p.bookingId));

        const pendingFromBookings = this.bookings.filter(b =>
            b.status === 'confirmed' &&
            b.paymentStatus !== 'paid' &&
            b.paymentStatus !== 'refunded' &&
            !completedIds.has(b._id) &&
            !this.suppressPendingFor.has(String(b._id))
        ).map(b => ({
            _id: `b_${b._id}`,
            createdAt: b.createdAt,
            transactionId: "-",
            status: "pending",
            userId: b.user || {},
            bookingId: b,
            amount: b.totalPrice,
            paymentMethod: "-",
        }));

        return [...this.payments, ...pendingFromBookings].sort((a: any, b: any) =>
            new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        );
    }

    // Contact Message Reply (WhatsApp Style)
    get groupedContacts() {
        const groups: { [email: string]: any[] } = {};
        for (const c of this.contacts) {
            if (!groups[c.email]) groups[c.email] = [];
            groups[c.email].push(c);
        }

        // Return sorted array of groups by latest message
        return Object.entries(groups).map(([email, msgs]) => {
            msgs.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
            return {
                email,
                name: msgs[0].name,
                messages: msgs,
                latestMessage: msgs[msgs.length - 1],
                hasUnread: msgs.some(m => m.status === 'new' || m.status === 'pending')
            };
        }).sort((a, b) => new Date(b.latestMessage.createdAt).getTime() - new Date(a.latestMessage.createdAt).getTime());
    }

    get activeChatThread() {
        if (!this.selectedChatEmail) return null;
        return this.groupedContacts.find(g => g.email === this.selectedChatEmail) || null;
    }

    async selectChatThread(email: string) {
        this.selectedChatEmail = email;
        this.adminReplyText = '';
        const thread = this.activeChatThread;

        if (thread && thread.hasUnread) {
            for (const msg of thread.messages) {
                if (msg.status === 'new' || msg.status === 'pending') {
                    msg.status = 'read';
                    const token = this.auth.token();
                    const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
                    this.api.put(`/contacts/${msg._id}`, { status: 'read' }, { headers }).catch(e => console.error("Error marking read", e));
                }
            }
            this.contacts = [...this.contacts];
            this.cdr.detectChanges();
        }

        setTimeout(() => {
            const chatHistory = document.querySelector('.admin-chat-history');
            if (chatHistory) chatHistory.scrollTop = chatHistory.scrollHeight;
        }, 50);
    }

    async sendAdminReply() {
        const thread = this.activeChatThread;
        if (!thread || !this.adminReplyText.trim()) return;

        // Find the latest unresponded message, or just the last message if all responded
        const targetMessage = thread.messages.slice().reverse().find(m => m.status !== 'responded') || thread.latestMessage;

        try {
            this.loading = true;
            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

            const response: any = await this.api.post(`/contacts/${targetMessage._id}/reply`, {
                replyMessage: this.adminReplyText
            }, { headers });

            // Update in local array
            const idx = this.contacts.findIndex(c => c._id === targetMessage._id);
            if (idx !== -1) {
                const updatedContact = response.contact || response;
                this.contacts[idx] = updatedContact;
                this.contacts = [...this.contacts]; // Force reference update for getters
                this.cdr.detectChanges();
            }

            this.adminReplyText = '';

            setTimeout(() => {
                const chatHistory = document.querySelector('.admin-chat-history');
                if (chatHistory) chatHistory.scrollTop = chatHistory.scrollHeight;
            }, 50);

        } catch (error: any) {
            console.error('Error sending reply:', error);
            this.message = 'Failed to send reply.';
            setTimeout(() => this.message = '', 3000);
        } finally {
            this.loading = false;
            this.cdr.detectChanges();
        }
    }

    onEnterAdminReply(event: Event) {
        event.preventDefault();
        if (this.adminReplyText.trim() && !this.loading) {
            this.sendAdminReply();
        }
    }
    // Additional Methods Restored from Undo
    async handleDelete(type: string, id: string) {
        if (!confirm(`Are you sure you want to delete this ${type}?`)) return;

        try {
            this.initialLoading = true;
            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

            if (type === 'user') await this.api.delete(`/users/${id}`, { headers });
            if (type === 'flight') await this.api.delete(`/flights/${id}`);
            if (type === 'booking') await this.api.delete(`/bookings/${id}`, { headers });
            if (type === 'contact') await this.api.delete(`/contacts/${id}`, { headers });
            if (type === 'destination') await this.api.delete(`/destinations/${id}`);

            this.message = `${type.charAt(0).toUpperCase() + type.slice(1)} deleted successfully!`;

            // Refresh corresponding list
            if (type === 'user') this.fetchUsers(true);
            if (type === 'flight') this.fetchFlights(true);
            if (type === 'booking') this.fetchBookings(true);
            if (type === 'contact') this.fetchContacts(true);
            if (type === 'destination') this.fetchDestinations(true);

        } catch (error: any) {
            console.error(`Error deleting ${type}:`, error);
            this.message = `Error deleting ${type}: ${error.message}`;
        } finally {
            this.initialLoading = false;
            this.cdr.detectChanges();
        }
    }
}

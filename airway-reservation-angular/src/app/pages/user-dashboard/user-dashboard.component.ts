import { Component, inject, OnInit, OnDestroy, Input, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterModule } from '@angular/router';
import { AuthService, User } from '../../services/auth.service';
import { ApiService } from '../../services/api.service';
import { Subscription, interval } from 'rxjs';

@Component({
    selector: 'app-user-dashboard',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule],
    templateUrl: './user-dashboard.component.html',
    styleUrls: ['./user-dashboard.component.css']
})
export class UserDashboardComponent implements OnInit, OnDestroy {
    auth = inject(AuthService);
    private api = inject(ApiService);
    private router = inject(Router);
    private route = inject(ActivatedRoute);
    private cdr = inject(ChangeDetectorRef);

    @Input() mode: string = ''; // Can be injected via router binding or data

    bookings: any[] = [];
    paymentsByBooking: { [key: string]: any[] } = {};
    messages: any[] = [];
    bookingsLoading = false;
    private messagePollingSub?: Subscription;

    // Chat UI state
    newMessageText = '';
    newMessageSubject = '';
    newMessageLoading = false;
    profileLoading = false;
    passwordLoading = false;
    messagesLoading = false;
    message = '';
    error = '';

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

    optimisticPaid = new Set<string>();

    ngOnInit() {
        // Check route data for mode if not passed as Input
        this.route.data.subscribe(data => {
            if (data['mode']) {
                this.mode = data['mode'];
            }

            const user = this.auth.user();
            if (user) {
                this.profileData = {
                    name: user.name || '',
                    email: user.email || '',
                    phone: user.phone || '',
                    address: user.address || ''
                };
                if (this.mode === 'bookings') {
                    this.loadBookings();
                } else if (this.mode === 'messages') {
                    this.loadMessages();
                }
            } else {
                this.router.navigate(['/login']);
            }
        });

        // Handle router state for messages (e.g. from payment)
        const nav = this.router.getCurrentNavigation(); // This only works in constructor usually? 
        // In ngOnInit, we can try to access history state if router params are gone.
        // However, Angular doesn't clear history.state automatically.
        const state = history.state;
        if (state?.paymentSuccess) {
            const tx = state.transactionId ? ` Transaction ID: ${state.transactionId}` : '';
            this.message = `Payment successful!${tx}`;
            setTimeout(() => { this.message = ''; this.cdr.detectChanges(); }, 5000);
            // Clear state? In Angular tricky without navigation
        }
    }

    ngOnDestroy() {
        this.stopMessagePolling();
    }

    startMessagePolling() {
        if (!this.messagePollingSub) {
            this.messagePollingSub = interval(5000).subscribe(() => {
                if (this.mode === 'messages' && !this.newMessageLoading) {
                    this.loadMessages(true); // Silent reload
                }
            });
        }
    }

    stopMessagePolling() {
        if (this.messagePollingSub) {
            this.messagePollingSub.unsubscribe();
            this.messagePollingSub = undefined;
        }
    }

    logout() {
        this.auth.logout();
    }

    // Summary Card Getters
    get totalBookings(): number {
        return this.bookings.length;
    }
    get confirmedBookings(): number {
        return this.bookings.filter(b => b.status === 'confirmed').length;
    }
    get cancelledBookings(): number {
        return this.bookings.filter(b => b.status === 'cancelled').length;
    }
    get paidBookings(): number {
        return this.bookings.filter(b => b.paymentStatus === 'paid').length;
    }

    async handleCancelBooking(booking: any) {
        if (booking.status === 'cancelled') return;

        // Show native prompt
        const reason = window.prompt("Enter reason for cancellation (Required):", "");
        if (reason === null) return; // user clicked Cancel
        if (!reason.trim()) {
            this.error = "Cancellation reason is required.";
            return;
        }

        try {
            this.bookingsLoading = true;
            this.error = '';

            // Call the new cancel endpoint
            await this.api.put(`/bookings/${booking._id}/cancel`, { cancelReason: reason });

            this.message = "Booking cancelled successfully.";
            setTimeout(() => this.message = "", 4000);

            await this.loadBookings();
        } catch (e: any) {
            console.error('Cancellation error', e);
            this.error = e.message || 'Failed to cancel booking.';
        } finally {
            this.bookingsLoading = false;
            this.cdr.detectChanges();
        }
    }

    async loadBookings() { // Renamed from fetchBookings
        try {
            this.bookingsLoading = true;
            this.error = '';
            // Headers handled via auth token check? 
            // Use explicit headers as we did in BookingComponent to be safe
            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

            const response: any = await this.api.get('/bookings/my-bookings', { headers });

            // Handle different API wrapper formats
            if (Array.isArray(response)) {
                this.bookings = response;
            } else if (response && Array.isArray(response.data)) {
                this.bookings = response.data;
            } else if (response && Array.isArray(response.items)) {
                this.bookings = response.items;
            } else {
                this.bookings = [];
                console.warn('Unexpected API response format for bookings', response);
            }
        } catch (error: any) {
            console.error('Error fetching bookings:', error);
            this.error = error.message || 'Failed to load bookings. Please try again.';
        } finally {
            this.bookingsLoading = false;
            this.cdr.detectChanges();
        }
    }

    async loadMessages(silent = false) {
        try {
            if (!silent) this.messagesLoading = true;
            if (!silent) this.error = '';

            const token = this.auth.token();
            if (!token) return;
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

            const response: any = await this.api.get('/contacts/my-messages', { headers });

            if (Array.isArray(response)) {
                this.messages = response;
            } else if (response && Array.isArray(response.data)) {
                this.messages = response.data;
            } else if (response && Array.isArray(response.items)) {
                this.messages = Array.isArray(response.items) ? response.items.reverse() : []; // Reverse to show oldest at top, newest at bottom
            } else {
                this.messages = [];
            }

            // Mark unread admin replies as read
            if (this.mode === 'messages') {
                const unreadMsgs = this.messages.filter((m: any) => m.replyMessage && !m.userRead && m.status === 'responded');
                if (unreadMsgs.length > 0) {
                    for (const m of unreadMsgs) {
                        m.userRead = true; // Optimistic local update
                        this.api.put(`/contacts/${m._id || m.id}/mark-read`, {}, { headers })
                            .catch(e => console.error("Error marking message as read", e));
                    }
                }
            }

            // Start polling if not already started
            this.startMessagePolling();

        } catch (error: any) {
            console.error('Error fetching messages:', error);
            if (!silent) this.error = error.message || 'Failed to load messages. Please try again.';
        } finally {
            if (!silent) this.messagesLoading = false;
            this.cdr.detectChanges();
        }
    }

    async sendNewMessage() {
        if (!this.newMessageText.trim() || !this.newMessageSubject.trim()) {
            this.error = "Please provide both subject and message.";
            setTimeout(() => { this.error = ''; this.cdr.detectChanges(); }, 3000);
            return;
        }

        this.newMessageLoading = true;
        this.error = '';

        try {
            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

            const payload = {
                name: this.profileData.name || this.auth.user()?.name,
                email: this.profileData.email || this.auth.user()?.email,
                subject: this.newMessageSubject,
                message: this.newMessageText,
                source: 'my-messages'
            };

            const response: any = await this.api.post('/contacts', payload, { headers });

            this.newMessageText = '';
            this.newMessageSubject = '';

            const newMsg = response.contact || response;
            // The backend returns { message: "...", id: "..." }
            const actualId = newMsg._id || newMsg.id;

            if (actualId) {
                const messageObj = {
                    ...payload,
                    _id: actualId,
                    createdAt: new Date().toISOString(),
                    status: 'pending'
                };
                this.messages = [...this.messages, messageObj];
                this.cdr.detectChanges();
                // Optionally call loadMessages(true) to ensure server sync if needed
                this.loadMessages(true);
            } else {
                await this.loadMessages();
            }

            setTimeout(() => {
                const history = document.querySelector('.user-chat-history');
                if (history) history.scrollTop = history.scrollHeight;
            }, 50);

        } catch (e: any) {
            this.error = e.message || "Failed to send message";
            setTimeout(() => { this.error = ''; this.cdr.detectChanges(); }, 4000);
        } finally {
            this.newMessageLoading = false;
            this.cdr.detectChanges();
        }
    }

    onEnterUserMessage(event: Event) {
        event.preventDefault();
        if (this.newMessageText.trim() && !this.newMessageLoading) {
            this.sendNewMessage();
        }
    }

    async handleProfileUpdate() {
        this.profileLoading = true;
        // Optimistic UI: Update immediately
        const originalProfile = { ...this.profileData }; // Backup for rollback
        this.message = 'Profile updated successfully!';

        // Clear message after delay
        setTimeout(() => {
            if (this.message === 'Profile updated successfully!') {
                this.message = '';
                this.cdr.detectChanges();
            }
        }, 3000);

        try {
            // Background Sync
            const res = await this.auth.updateProfile(this.profileData);
            if (!res.success) {
                throw new Error(res.error || 'Failed to update profile');
            }
        } catch (error: any) {
            // Rollback on error
            console.error('Profile update failed', error);
            this.profileData = originalProfile;
            this.message = 'Error updating profile: ' + (error.message || 'Unknown error');
        } finally {
            this.profileLoading = false;
            this.cdr.detectChanges();
        }
    }

    async handleChangePassword() {
        if (this.pwdForm.newPassword !== this.pwdForm.confirmPassword) {
            this.message = 'New password and confirm do not match';
            setTimeout(() => { this.message = ''; this.cdr.detectChanges(); }, 3000);
            return;
        }

        this.passwordLoading = true;
        // Optimistic UI
        this.message = 'Password updated successfully';
        const formBackup = { ...this.pwdForm };
        // Reset form immediately
        this.pwdForm = { currentPassword: '', newPassword: '', confirmPassword: '' };

        try {
            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

            await this.api.put('/users/change-password', {
                currentPassword: formBackup.currentPassword,
                newPassword: formBackup.newPassword
            }, { headers });

        } catch (error: any) {
            this.message = error.message || 'Error updating password';
            // Restore form on error
            this.pwdForm = formBackup;
        } finally {
            this.passwordLoading = false;
            setTimeout(() => { this.message = ''; this.cdr.detectChanges(); }, 4000);
            this.cdr.detectChanges();
        }
    }

    handlePayment(booking: any) {
        this.router.navigate(['/pay', booking._id]);
    }

    async loadPaymentDetails(bookingId: string) {
        if (this.paymentsByBooking[bookingId]) return;

        try {
            const token = this.auth.token();
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
            const data: any = await this.api.get(`/payments?bookingId=${bookingId}`, { headers });

            this.paymentsByBooking[bookingId] = Array.isArray(data) ? data : [data];
        } catch (error) {
            console.error('Failed to load payment details', error);
        } finally {
            this.cdr.detectChanges();
        }
    }

    getStatusBadgeClass(status: string): string {
        const statusClasses: any = {
            confirmed: "status-confirmed",
            pending: "status-pending",
            cancelled: "status-cancelled",
            paid: "status-paid",
            unpaid: "status-unpaid",
            refunded: "status-refunded",
        };
        return statusClasses[status] || "";
    }

    getStatusLabel(status: string): string {
        const code = String(status || "").toLowerCase();
        if (code === "paid") return "SUCCESS";
        if (code === "unpaid") return "PENDING";
        return (status || "").toString();
    }

    viewTicket(booking: any, autoDownload = false, paymentStatus = "paid") {
        const flight = booking.flight || {};
        const date = booking.flight?.departureTime ? new Date(booking.flight.departureTime) : null;
        const isPaid = String(paymentStatus).toLowerCase() === "paid";
        const statusText = isPaid ? "Confirmed & Paid" : "Payment Pending";
        const statusColors = isPaid ? { bg: "#e6ffed", fg: "#0a7f2e" } : { bg: "#ffecec", fg: "#b10e0e" };

        const html = `
      <html>
      <head>
        <title>Ticket #${booking._id.slice(-6)}</title>
      <style>
        body { font-family: 'Inter', sans-serif; padding: 24px; color: #fff; background: #050505; }
        .ticket { border: 1px solid rgba(255,255,255,0.05); border-radius: 16px; padding: 24px; max-width: 800px; margin: 0 auto; background: rgba(20, 20, 25, 0.8); box-shadow: 0 10px 40px rgba(0,0,0,0.5); }
        .header { display:flex; justify-content: space-between; align-items:center; margin-bottom: 20px; border-bottom: 1px solid rgba(255,255,255,0.05); padding-bottom: 16px; }
        .title { font-size: 24px; font-weight: 700; color: #00F0FF; text-transform: uppercase; letter-spacing: 1px; }
        .meta { color:#aaa; font-size: 14px; font-weight: 600; }
        .section { margin-top: 20px; }
        table { width:100%; border-collapse: collapse; }
        th, td { text-align: left; padding: 12px; border-bottom: 1px solid rgba(255,255,255,0.05); }
        th { color: #888; text-transform: uppercase; font-size: 12px; letter-spacing: 0.5px; }
        td { color: #fff; font-size: 15px; font-weight: 500; }
        tr:nth-child(even) { background: rgba(255,255,255,0.02); }
        .badge { display:inline-block; padding: 6px 12px; border-radius: 999px; font-weight:700; font-size: 12px; background: ${isPaid ? 'rgba(0, 255, 255, 0.1)' : 'rgba(255, 193, 7, 0.1)'}; color: ${isPaid ? '#00F0FF' : '#ffc107'}; border: 1px solid ${isPaid ? 'rgba(0, 255, 255, 0.3)' : 'rgba(255, 193, 7, 0.3)'}; text-transform: uppercase; letter-spacing: 0.5px; }
        .print { margin-top: 24px; color: #888; }
        .controls { margin-top: 20px; display: ${autoDownload ? "none" : "block"}; }
        .btn { padding: 12px 20px; background: #FF2DE6; color: #050505; border:none; border-radius: 8px; cursor:pointer; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; transition: all 0.2s ease; }
        .btn:hover { transform: translateY(-2px); box-shadow: 0 0 20px rgba(255, 45, 230, 0.4); }
        .note { margin-top: 16px; font-size: 13px; color: #ff6b6b; font-weight: 600; padding: 12px; background: rgba(220, 53, 69, 0.1); border: 1px solid rgba(220, 53, 69, 0.3); border-radius: 8px; }
        @media print { body { background: white; color: black; } .ticket { border: 1px solid #ccc; box-shadow: none; background: white; } .title, th { color: black; } td { color: #333; } .btn { display: none; } }
      </style>
      </head>
      <body>
        <div class="ticket">
          <div class="header">
            <div class="title">Boarding Pass</div>
            <div class="meta">Ticket #${booking._id.slice(-6)}</div>
          </div>
          <div class="section">
            <table>
              <tr><th>Passenger</th><td>${this.auth.user()?.name || ""}</td></tr>
              <tr><th>Flight</th><td>${flight.flightNumber || "—"}</td></tr>
              <tr><th>Route</th><td>${flight.origin || "—"} → ${flight.destination || "—"}</td></tr>
              <tr><th>Departure</th><td>${date ? date.toLocaleString() : "—"}</td></tr>
              <tr><th>Seats</th><td>${booking.seats || "—"}</td></tr>
              <tr><th>Total ${isPaid ? "Paid" : "Due"}</th><td>$${booking.totalPrice || 0}</td></tr>
              <tr><th>Status</th><td><span class="badge">${statusText}</span></td></tr>
            </table>
            ${isPaid ? "" : '<div class="note">This ticket is provisional and not valid for travel until payment is completed.</div>'}
          </div>
          <div class="print">
            <small>Presented by RVM Airways • This is your e-ticket. Keep a copy for your records.</small>
          </div>
          <div class="controls">
            <button class="btn" onclick="window.print()">Print / Save PDF</button>
          </div>
        </div>
        ${autoDownload ? "<script>window.onload = () => window.print();</script>" : ""}
      </body>
      </html>
      `;

        const w = window.open("", "_blank");
        if (!w) {
            alert("Please allow popups to view tickets.");
            return;
        }
        w.document.write(html);
        w.document.close();
    }
}

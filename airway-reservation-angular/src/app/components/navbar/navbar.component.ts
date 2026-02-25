import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router, NavigationEnd } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ApiService } from '../../services/api.service';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs/operators';
import { interval, Subscription } from 'rxjs';

@Component({
    selector: 'app-navbar',
    standalone: true,
    imports: [CommonModule, RouterModule],
    templateUrl: './navbar.component.html',
    styleUrls: ['./navbar.component.css']
})
export class NavbarComponent {
    private auth = inject(AuthService);
    private api = inject(ApiService);
    private router = inject(Router);

    menuOpen = signal(false);
    unreadCount = signal(0);
    private pollingSub?: Subscription;

    // Expose auth signals
    user = this.auth.user;
    isAuthenticated = this.auth.isAuthenticated;
    isAdmin = this.auth.isAdmin;

    // Track if we are on an admin route
    isAdminRoute = toSignal(
        this.router.events.pipe(
            filter(event => event instanceof NavigationEnd),
            map(() => this.router.url.startsWith('/admin'))
        ),
        { initialValue: false }
    );

    // Also check initial url (optional, but toSignal handles it if we start on admin?) 
    // actually router.url is available immediately? 
    // simple getter might be enough if change detection runs on navigation.
    // But signals are better.

    get isHome() {
        return this.router.url === '/';
    }

    ngOnInit() {
        // Poll for unread messages if user is logged in
        this.pollingSub = interval(5000).subscribe(() => {
            if (this.isAuthenticated() && !this.isAdmin()) {
                this.checkUnread();
            } else {
                this.unreadCount.set(0);
            }
        });

        // Initial check
        setTimeout(() => {
            if (this.isAuthenticated() && !this.isAdmin()) {
                this.checkUnread();
            }
        }, 1000);
    }

    ngOnDestroy() {
        if (this.pollingSub) {
            this.pollingSub.unsubscribe();
        }
    }

    async checkUnread() {
        try {
            const token = this.auth.token();
            if (!token) return;
            const headers = { 'Authorization': `Bearer ${token}` };
            const response: any = await this.api.get('/contacts/my-messages', { headers });

            let messages = [];
            if (Array.isArray(response)) messages = response;
            else if (response && Array.isArray(response.data)) messages = response.data;
            else if (response && Array.isArray(response.items)) messages = response.items;

            // Unread = admin has responded but user hasn't read it
            const count = messages.filter((m: any) => m.replyMessage && !m.userRead && m.status === 'responded').length;
            this.unreadCount.set(count);
        } catch (e) {
            // Ignore polling errors silently
        }
    }

    toggleMenu() {
        this.menuOpen.update(v => !v);
    }

    logout() {
        this.auth.logout();
        this.unreadCount.set(0);
        this.router.navigate(['/']);
    }
}

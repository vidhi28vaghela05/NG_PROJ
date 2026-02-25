import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { ApiService } from '../../services/api.service';

@Component({
    selector: 'app-home',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule],
    templateUrl: './home.component.html',
    styleUrls: ['./home.component.css']
})
export class HomeComponent implements OnInit {
    private router = inject(Router);
    private api = inject(ApiService);

    searchData = {
        origin: '',
        destination: '',
        date: ''
    };

    uniqueOrigins = signal<string[]>([]);
    uniqueDestinations = signal<string[]>([]);

    async ngOnInit() {
        try {
            const data: any[] = await this.api.get('/flights');
            const origins = new Set<string>();
            const dests = new Set<string>();

            data.forEach(f => {
                if (f.origin) origins.add(f.origin);
                if (f.destination) dests.add(f.destination);
            });

            this.uniqueOrigins.set(Array.from(origins).sort());
            this.uniqueDestinations.set(Array.from(dests).sort());
        } catch (e) {
            console.error("Failed to fetch flights for suggestions", e);
        }
    }

    handleSearch() {
        const queryParams: any = {};
        if (this.searchData.origin) queryParams.origin = this.searchData.origin;
        if (this.searchData.destination) queryParams.destination = this.searchData.destination;
        if (this.searchData.date) queryParams.date = this.searchData.date;

        this.router.navigate(['/search'], { queryParams });
    }
}

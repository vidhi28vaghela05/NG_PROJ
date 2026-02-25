import { Component, inject, signal, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-chat-widget',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './chat-widget.html',
  styleUrl: './chat-widget.css'
})
export class ChatWidgetComponent implements OnInit {
  isOpen = false;
  hasStartedChat = false;

  name = '';
  email = '';
  messageText = '';
  loading = false;
  error = '';

  messages: any[] = [];

  private api = inject(ApiService);
  private auth = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);

  ngOnInit() {
    const user = this.auth.user();
    if (user) {
      this.name = user.name;
      this.email = user.email;
      this.hasStartedChat = true; // Skip form if logged in
      this.loadMessages();
    }
  }

  toggleChat() {
    this.isOpen = !this.isOpen;
    if (this.isOpen && this.auth.user()) {
      this.loadMessages();
    }
  }

  startChat() {
    if (!this.name.trim() || !this.email.trim()) {
      this.error = "Please provide both name and email.";
      return;
    }
    this.error = '';
    this.hasStartedChat = true;
    this.loadMessages(); // Try to load past messages for this email if any exist publically (though API might require auth, if so we just start an empty array)
  }

  async loadMessages() {
    try {
      const token = this.auth.token();
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

      // If not authenticated, the API might reject /my-messages. 
      // For a public widget session, we just keep local state if they aren't logged in.
      if (token) {
        const response: any = await this.api.get('/contacts/my-messages/chat', { headers });
        this.messages = Array.isArray(response.items) ? response.items.reverse() : (Array.isArray(response) ? response.reverse() : []);
      }
    } catch (e) {
      console.warn("Could not load previous messages:", e);
    }
  }

  async sendMessage() {
    if (!this.messageText.trim()) return;

    this.loading = true;
    this.error = '';

    try {
      const payload = {
        name: this.name,
        email: this.email,
        subject: 'Website Chat Inquiry',
        message: this.messageText,
        source: 'chat-widget'
      };

      const token = this.auth.token();
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

      const response: any = await this.api.post('/contacts', payload, { headers });

      this.messageText = '';

      // Add to local view
      this.messages = [...this.messages, {
        ...payload,
        _id: response.contact?._id || response.id || response._id || Date.now().toString(),
        createdAt: response.contact?.createdAt || response.createdAt || new Date().toISOString(),
        status: 'pending'
      }];

      this.cdr.detectChanges();

      setTimeout(() => {
        const history = document.querySelector('.widget-chat-history');
        if (history) history.scrollTop = history.scrollHeight;
      }, 50);

    } catch (err: any) {
      this.error = err.message || 'Failed to send message';
    } finally {
      this.loading = false;
    }
  }

  onEnter(event: Event) {
    event.preventDefault();
    if (this.messageText.trim() && !this.loading) {
      this.sendMessage();
    }
  }
}

import { Component, computed, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Header } from '@app/layout/main-layout/header/header';
import { Sidebar } from '@app/layout/main-layout/sidebar/sidebar';
import { ContactService } from '@core/services/contact.service';
import { Loader } from '@shared/loader/loader';
import { Modal } from '@shared/modal/modal';
import { ModalService } from '@core/services/modal.service';
import { TaskService } from '@core/services/task.service';

/** MainLayout — shell for authenticated pages: sidebar, header, router outlet, and the app-wide modal/loader. */
@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [RouterOutlet, Sidebar, Header, Loader, Modal],
  templateUrl: './main-layout.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './main-layout.scss',
})
export class MainLayout implements OnInit {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private contactService = inject(ContactService);
  private taskService = inject(TaskService);
  /** Read by the template to drive the app-wide modal shell. */
  modalService = inject(ModalService);

  // ─── COMPUTED ─────────────────────────────────────────────
  isLoading = computed(() => this.contactService.isLoading() || this.taskService.isLoading());

  // ─── LIFECYCLE ────────────────────────────────────────────

  ngOnInit(): void {
    this.contactService.getAll();
    this.taskService.getAll();
  }
}

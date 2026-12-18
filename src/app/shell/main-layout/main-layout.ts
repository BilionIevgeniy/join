import { Component, DestroyRef, computed, inject, OnInit, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Header } from './header/header';
import { Sidebar } from './sidebar/sidebar';
import { ContactsStore } from '@features/contacts';
import { Loader } from '@shared/ui/loader/loader';
import { ImageViewerService } from '@shared/ui/image-viewer/image-viewer.service';
import { Modal } from '@shared/ui/modal/modal';
import { ModalService } from '@shared/ui/modal/modal.service';
import { TasksStore } from '@features/tasks';

/** MainLayout — shell for authenticated pages: sidebar, header, router outlet, and the app-wide modal/loader. */
@Component({
  selector: 'app-main-layout',
  imports: [RouterOutlet, Sidebar, Header, Loader, Modal],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.scss',
})
export class MainLayout implements OnInit {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private contactsStore = inject(ContactsStore);
  private tasksStore = inject(TasksStore);
  /** Read by the template to drive the app-wide modal shell. */
  modalService = inject(ModalService);

  // ─── STATE ────────────────────────────────────────────────
  /** Signed out, but still here: the page goes, with everything typed into it. */
  isLeftBehind = signal(false);

  // ─── COMPUTED ─────────────────────────────────────────────
  isLoading = computed(() => this.contactsStore.isLoading() || this.tasksStore.isLoading());

  // ─── LIFECYCLE ────────────────────────────────────────────

  constructor() {
    const imageViewer = inject(ImageViewerService);
    inject(DestroyRef).onDestroy(() => {
      this.modalService.dismiss();
      imageViewer.close();
    });
  }

  /**
   * A store loads by itself when a user signs in. This is for a user who comes back from a public
   * page: the stores still hold what they loaded before, and others may have changed it.
   */
  ngOnInit(): void {
    this.contactsStore.reload();
    this.tasksStore.reload();
  }
}

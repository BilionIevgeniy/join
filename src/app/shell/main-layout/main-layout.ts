import {
  Component,
  DestroyRef,
  computed,
  inject,
  OnInit,
  ChangeDetectionStrategy,
} from '@angular/core';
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
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './main-layout.scss',
})
export class MainLayout implements OnInit {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private contactsStore = inject(ContactsStore);
  private tasksStore = inject(TasksStore);
  /** Read by the template to drive the app-wide modal shell. */
  modalService = inject(ModalService);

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

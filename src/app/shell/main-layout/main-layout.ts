import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { AuthStore } from '@features/auth';
import { Header } from './header/header';
import { Sidebar } from './sidebar/sidebar';
import { ContactsStore } from '@features/contacts';
import { Loader } from '@shared/ui/loader/loader';
import { ImageViewerService } from '@shared/ui/image-viewer/image-viewer.service';
import { Modal } from '@shared/ui/modal/modal';
import { ModalService } from '@shared/ui/modal/modal.service';
import { TasksStore } from '@features/tasks';
import { InvitationsStore, WorkspacesStore } from '@features/workspaces';
import { Button } from '@shared/ui/button/button';
import { watchWorkspace } from './watch-workspace';

/** MainLayout — shell for authenticated pages: sidebar, header, router outlet, and the app-wide modal/loader. */
@Component({
  selector: 'app-main-layout',
  imports: [Button, RouterOutlet, Sidebar, Header, Loader, Modal],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.scss',
  host: { '(document:visibilitychange)': 'onVisibilityChange()' },
})
export class MainLayout implements OnInit {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private contactsStore = inject(ContactsStore);
  private tasksStore = inject(TasksStore);
  private authStore = inject(AuthStore);
  private router = inject(Router);
  private invitationsStore = inject(InvitationsStore);
  /** Read by the template: without a workspace there is no page to show. */
  workspacesStore = inject(WorkspacesStore);
  /** Read by the template to drive the app-wide modal shell. */
  modalService = inject(ModalService);

  // ─── STATE ────────────────────────────────────────────────
  /** Signed out, but still here: the page goes, with everything typed into it. */
  isLeftBehind = signal(false);

  private main = viewChild<ElementRef<HTMLElement>>('main');

  // ─── COMPUTED ─────────────────────────────────────────────
  /** Without a workspace the lists are empty, which must not look like an empty board. */
  isLoading = computed(
    () =>
      this.workspacesStore.isOpening() ||
      this.contactsStore.isLoading() ||
      this.tasksStore.isLoading(),
  );

  // ─── LIFECYCLE ────────────────────────────────────────────

  constructor() {
    const imageViewer = inject(ImageViewerService);
    watchWorkspace(() => this.main()?.nativeElement.focus());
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

  /** For an account that was deleted while the tab was open: nothing here works any more. */
  async backToLogin(): Promise<void> {
    if ((await this.authStore.signOut()) === 'failed') return;
    try {
      await this.router.navigate(['/', RoutesEnum.LOGIN]);
    } catch {
      this.isLeftBehind.set(true);
    }
  }

  /**
   * Back in this tab: the user may have been invited or removed meanwhile. In the background, as
   * the open page can hold typed text; it changes only when its workspace is gone.
   */
  onVisibilityChange(): void {
    if (document.visibilityState !== 'visible') return;
    this.workspacesStore.reload();
    this.invitationsStore.reload();
  }
}

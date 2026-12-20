import { Component, computed, effect, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { AuthStore } from '@features/auth';
import { Button } from '@shared/ui/button/button';
import { ConfirmDialog } from '@shared/ui/confirm-dialog/confirm-dialog';
import { FormError } from '@shared/ui/form-error/form-error';
import { Loader } from '@shared/ui/loader/loader';
import { ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';
import { MembersStore } from '../data-access/members.store';
import { SettingsOutcome, WorkspaceSettingsStore } from '../data-access/workspace-settings.store';
import { WorkspacesStore } from '../data-access/workspaces.store';
import { Member } from '../domain/member.model';
import { DeleteWorkspaceDialog, TransferForm, WorkspaceNameForm } from '../ui';

const NEW_WORKSPACE = 'As you own no other workspace, you get a new, empty one.';

/**
 * WorkspaceSettingsPage — the owner renames the current workspace, hands it over or deletes it.
 * `ownerGuard` lets only the owner in; whoever stops being one while the page is open leaves it.
 */
@Component({
  selector: 'app-workspace-settings-page',
  imports: [Button, FormError, Loader, TransferForm, WorkspaceNameForm],
  templateUrl: './workspace-settings-page.html',
  styleUrl: './workspace-settings-page.scss',
})
export class WorkspaceSettingsPage implements OnInit {
  private workspacesStore = inject(WorkspacesStore);
  private authStore = inject(AuthStore);
  private modalService = inject(ModalService);
  private toast = inject(ToastService);
  private router = inject(Router);
  protected settingsStore = inject(WorkspaceSettingsStore);
  protected membersStore = inject(MembersStore);

  protected workspace = this.workspacesStore.current;
  protected permissions = this.workspacesStore.permissions;

  /** Everyone but the user. Empty also while nothing has loaded: see {@link knowsMembers}. */
  protected others = computed(() =>
    this.membersStore.entities().filter(({ id }) => id !== this.authStore.currentUserId()),
  );
  /** A loaded list holds at least the owner. Without one, "nobody else" would be a guess. */
  protected knowsMembers = computed(() => this.membersStore.entities().length > 0);
  private ownsAnother = computed(
    () => this.workspacesStore.entities().filter(({ role }) => role === 'owner').length > 1,
  );

  protected nameRefusal = signal<string | null>(null);
  protected transferRefusal = signal<string | null>(null);
  private deleteRefusal = signal<string | null>(null);

  /** The workspace the page was open for, to tell a lost role from a switch. */
  private ownedId: string | null = null;
  private isHandingOver = false;

  constructor() {
    // Also on its first run: a switch of the workspace makes the page again, without the guard.
    effect(() => {
      const workspace = this.workspace();
      if (!workspace) return;
      if (this.permissions().canRename) {
        this.ownedId = workspace.id;
        return;
      }
      if (workspace.id === this.ownedId && !this.isHandingOver) {
        this.toast.error(`You are no longer the owner of ${workspace.name}.`);
      }
      this.openBoard();
    });
  }

  /** The store lives as long as the tab: others may have joined or left since the last visit. */
  ngOnInit(): void {
    this.membersStore.reload();
  }

  protected async rename(name: string): Promise<void> {
    this.nameRefusal.set(null);
    const outcome = await this.settingsStore.rename(name);
    if (this.isRefused(outcome)) return this.nameRefusal.set(outcome.message);
    this.toast.success('The name has been saved.');
  }

  protected confirmTransfer(member: Member): void {
    this.transferRefusal.set(null);
    const name = `${member.firstName} ${member.lastName}`.trim();
    const workspace = this.workspace()?.name;
    const modal = this.modalService.open(ConfirmDialog, {
      inputs: {
        heading: `Make ${name} the owner?`,
        text: [
          `${name} then decides about the name, the members and the end of ${workspace}.`,
          'You stay as a member.',
          ...(this.ownsAnother() ? [] : [NEW_WORKSPACE]),
        ].join(' '),
        confirmLabel: 'Hand over',
      },
      syncInputs: { isBusy: this.settingsStore.isSaving },
      actions: {
        confirmed: async () => {
          if (this.settingsStore.isSaving()) return;
          this.isHandingOver = true;
          const outcome = await this.settingsStore.transfer(member.id);
          this.isHandingOver = outcome.isSaved;
          await modal.close();
          if (this.isRefused(outcome)) return this.transferRefusal.set(outcome.message);
          const { replacement } = outcome;
          const added = replacement ? ` Your new workspace is ${replacement.name}.` : '';
          this.toast.success(`${name} now owns ${workspace}.${added}`);
        },
        cancelled: () => modal.close(),
      },
    });
  }

  /** The shell says that the workspace is gone, as it does after leaving one. */
  protected confirmDeletion(): void {
    this.deleteRefusal.set(null);
    const modal = this.modalService.open(DeleteWorkspaceDialog, {
      inputs: { name: this.workspace()?.name, text: this.deletionText() },
      syncInputs: { isBusy: this.settingsStore.isSaving, refusal: this.deleteRefusal },
      actions: {
        confirmed: async () => {
          if (this.settingsStore.isSaving()) return;
          const outcome = await this.settingsStore.delete();
          if (this.isRefused(outcome)) {
            this.deleteRefusal.set(outcome.message);
            // A click beside the dialog has closed it meanwhile.
            if (!modal.isOpen() && outcome.message) this.toast.error(outcome.message);
            return;
          }
          this.openBoard();
        },
        edited: () => this.deleteRefusal.set(null),
        cancelled: () => modal.close(),
      },
    });
  }

  private deletionText(): string {
    const count = this.others().length;
    const people = count === 1 ? '1 other person' : `${count} other people`;
    return [
      'All its tasks, contacts and attachments are deleted for good.',
      ...(count > 0 ? [`Everyone in it loses access at once: right now ${people}.`] : []),
      ...(this.ownsAnother() ? [] : [NEW_WORKSPACE]),
    ].join(' ');
  }

  /** After a refusal the lists load again: the user may not be the owner any more, or a member left. */
  private isRefused(outcome: SettingsOutcome): outcome is SettingsOutcome & { isSaved: false } {
    if (outcome.isSaved) return false;
    this.workspacesStore.reload();
    this.membersStore.reload();
    return true;
  }

  private openBoard(): void {
    void this.router.navigate(['/', RoutesEnum.BOARD]);
  }
}

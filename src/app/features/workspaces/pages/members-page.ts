import { Component, computed, ElementRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { AuthStore } from '@features/auth';
import { Button } from '@shared/ui/button/button';
import { ConfirmDialog } from '@shared/ui/confirm-dialog/confirm-dialog';
import { Loader } from '@shared/ui/loader/loader';
import { ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';
import { InvitationsStore } from '../data-access/invitations.store';
import { MembersStore } from '../data-access/members.store';
import { PendingInvitationsStore } from '../data-access/pending-invitations.store';
import { WorkspacesStore } from '../data-access/workspaces.store';
import { Invitation, PendingInvitation } from '../domain/invitation.model';
import { Member } from '../domain/member.model';
import { InvitationList, InviteForm, MemberList, PendingInvitationList } from '../ui';

/**
 * MembersPage — the invitations to the user, the members of the current workspace, and what the
 * user may do: an owner invites, withdraws and removes, a member leaves.
 */
@Component({
  selector: 'app-members-page',
  imports: [
    Button,
    InvitationList,
    InviteForm,
    Loader,
    MemberList,
    PendingInvitationList,
    RouterLink,
  ],
  templateUrl: './members-page.html',
  styleUrl: './members-page.scss',
})
export class MembersPage implements OnInit {
  private workspacesStore = inject(WorkspacesStore);
  private authStore = inject(AuthStore);
  private modalService = inject(ModalService);
  private toast = inject(ToastService);
  private router = inject(Router);
  protected invitationsStore = inject(InvitationsStore);
  protected membersStore = inject(MembersStore);
  protected pendingStore = inject(PendingInvitationsStore);
  protected readonly settingsRoute = `/${RoutesEnum.WORKSPACE}`;

  protected workspace = this.workspacesStore.current;
  protected permissions = this.workspacesStore.permissions;
  protected isLeaving = this.workspacesStore.isSaving;
  protected ownId = this.authStore.currentUserId;
  /** The loader only before the first list: a reload keeps the list, and the typed address. */
  protected isLoadingMembers = computed(
    () => this.membersStore.isLoading() && this.membersStore.entities().length === 0,
  );

  /** Shown in the form, next to the address it is about. */
  protected inviteRefusal = signal<string | null>(null);
  /** The invitation was refused because the owner's own address is not confirmed. */
  protected isUnproven = signal(false);
  protected readonly proofRoute = `/${RoutesEnum.FORGOT_PASSWORD}`;
  protected isInviting = signal(false);

  private heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private inviteForm = viewChild(InviteForm);

  /** The stores live as long as the tab: others may have joined or left since the last visit. */
  ngOnInit(): void {
    this.membersStore.reload();
    this.invitationsStore.reload();
    this.pendingStore.reload();
  }

  protected async invite(email: string): Promise<void> {
    this.clearRefusal();
    this.isInviting.set(true);
    const outcome = await this.pendingStore.invite(email);
    this.isInviting.set(false);
    if (!outcome.isSent) {
      // The user may not be the owner any more.
      this.workspacesStore.reload();
      this.isUnproven.set(outcome.isUnproven === true);
      return this.inviteRefusal.set(outcome.message);
    }
    this.inviteForm()?.clear();
    this.toast.success(`Invitation for ${email} saved. They see it under Members once signed in.`);
  }

  protected clearRefusal(): void {
    this.inviteRefusal.set(null);
    this.isUnproven.set(false);
  }

  protected confirmRevocation({ id, email }: PendingInvitation): void {
    const modal = this.modalService.open(ConfirmDialog, {
      inputs: {
        heading: `Withdraw the invitation for ${email}?`,
        text: 'They can no longer accept it. You can invite them again at any time.',
        confirmLabel: 'Withdraw',
      },
      syncInputs: { isBusy: this.pendingStore.isSaving },
      actions: {
        confirmed: async () => {
          if (this.pendingStore.isSaving()) return;
          const outcome = await this.pendingStore.revoke(id);
          if (outcome === 'failed') return this.workspacesStore.reload();
          await modal.close();
          this.focusHeading();
          if (outcome === 'revoked') return this.toast.success('The invitation is withdrawn.');
          // Accepted meanwhile, perhaps: then they are in the list of members.
          this.membersStore.reload();
          this.toast.error('This invitation was no longer open.');
        },
        cancelled: () => modal.close(),
      },
    });
  }

  /** The joined workspace opens, so the board is where the user wants to be. */
  protected async accept(invitation: Invitation): Promise<void> {
    if (this.invitationsStore.isSaving()) return;
    if (!(await this.invitationsStore.accept(invitation))) return this.focusHeading();
    await this.router.navigate(['/', RoutesEnum.BOARD]);
    this.toast.success(`You are now a member of ${invitation.workspaceName}.`);
  }

  protected async decline(invitation: Invitation): Promise<void> {
    if (this.invitationsStore.isSaving()) return;
    const isDeclined = await this.invitationsStore.decline(invitation.id);
    this.focusHeading();
    if (isDeclined) this.toast.success('Invitation declined.');
  }

  protected confirmRemoval(member: Member): void {
    const name = `${member.firstName} ${member.lastName}`.trim();
    const modal = this.modalService.open(ConfirmDialog, {
      inputs: {
        heading: `Remove ${name}?`,
        text: 'They lose access at once, and their contact is taken off all tasks. The tasks stay.',
        confirmLabel: 'Remove',
      },
      syncInputs: { isBusy: this.membersStore.isSaving },
      actions: {
        confirmed: async () => {
          if (this.membersStore.isSaving() || !(await this.membersStore.remove(member.id))) return;
          await modal.close();
          // The button that opened the dialog is gone with the member.
          this.focusHeading();
          this.toast.success(`${name} has been removed.`);
        },
        cancelled: () => modal.close(),
      },
    });
  }

  /** The shell says that the workspace is gone, as it does when an owner removes the user. */
  protected confirmLeaving(): void {
    const modal = this.modalService.open(ConfirmDialog, {
      inputs: {
        heading: `Leave ${this.workspace()?.name}?`,
        text: 'You lose access at once, and your contact is taken off all tasks. The tasks stay. You need a new invitation to come back.',
        confirmLabel: 'Leave',
      },
      syncInputs: { isBusy: this.isLeaving },
      actions: {
        confirmed: async () => {
          if (!this.isLeaving()) await this.workspacesStore.leave();
        },
        cancelled: () => modal.close(),
      },
    });
  }

  /** The button that had the focus has left the page. */
  private focusHeading(): void {
    this.heading().nativeElement.focus();
  }
}

// CRM module: the client-safe public API (PROG-A1). Only components that are fine in a client bundle.
// The Space contact search the "send to specific people" panel uses (a 'use server' action: client-safe RPC).
export {
  searchSpaceMemberRecipientsAction,
  startSpaceMemberEmailInApp,
  type SpaceRecipientOption,
} from '@/modules/crm/components/space-member-composer-actions'

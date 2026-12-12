import { createBrowserRouter, Navigate } from 'react-router';
import { isPlatform, PERMS, useAuth } from '../lib/auth';
import { ActivatePage } from '../features/auth/ActivatePage';
import { ChangePasswordPage } from '../features/auth/ChangePasswordPage';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage';
import { LoginPage } from '../features/auth/LoginPage';
import { CasePage } from '../features/cases/CasePage';
import { CaseQueuePage } from '../features/cases/queue/CaseQueuePage';
import { CaseSheet } from '../features/cases/sheet/CaseSheet';
import { PaymentRemindersPage } from '../features/payments/PaymentRemindersPage';
import { CustomersPage } from '../features/customers/CustomersPage';
import { Customer360Page } from '../features/customers/Customer360Page';
import { PolicyListPage } from '../features/policies/PolicyListPage';
import { PolicySheet } from '../features/policies/PolicySheet';
import { CaptureLeadPage } from '../features/leads/capture/CaptureLeadPage';
import { LeadDetailSheet } from '../features/leads/LeadDetailSheet';
import { LeadListPage } from '../features/leads/LeadListPage';
import { MePage } from '../features/me/MePage';
import { TodayPage } from '../features/today/TodayPage';
import { ImportUsersPage } from '../features/users/ImportUsersPage';
import { UsersPage } from '../features/users/UsersPage';
import { EntitiesPage } from '../features/entities/EntitiesPage';
import { CampaignsPage } from '../features/masters/CampaignsPage';
import { DispositionsPage } from '../features/masters/DispositionsPage';
import { LeadSourcesPage } from '../features/masters/LeadSourcesPage';
import { InsurersPage } from '../features/platform/InsurersPage';
import { LinesOfBusinessPage } from '../features/platform/LinesOfBusinessPage';
import { OpsPage } from '../features/platform/ops/OpsPage';
import { FieldRegistryPage } from '../features/platform/registry/FieldRegistryPage';
import { TenantsPage } from '../features/platform/TenantsPage';
import { UsagePage } from '../features/platform/usage/UsagePage';
import { SetupDirectory, SetupLayout } from '../features/setup/SetupLayout';
import { EndorsementReasonsPage } from '../features/platform/reasons/ReasonsPage';
import { EntityForm } from '../features/entities/EntityForm';
import { BrandingPage } from '../features/branding/BrandingPage';
import { RolesPage } from '../features/access/RolesPage';
import { RenewalItemSheet } from '../features/renewals/RenewalItemSheet';
import { ServicingQueuePage } from '../features/servicing/ServicingQueuePage';
import { RenewalsPage } from '../features/renewals/RenewalsPage';
import { ClaimsPage } from '../features/claims/ClaimsPage';
import { ClaimPage } from '../features/claims/ClaimPage';
import { ClaimIntakePage } from '../features/claims/ClaimIntakePage';
import { EndorsementsPage } from '../features/endorsements/EndorsementsPage';
import { EndorsementPage } from '../features/endorsements/EndorsementPage';
import { AppShell } from './AppShell';
import { RequireAuth } from './RequireAuth';
import { DirectoryOutlet } from '../ui/Directory';
import { MastersDirectory } from '../features/platform/masters/MastersDirectory';
import { MasterCatalogPage } from '../features/platform/masters/MasterCatalogPage';
import { NotFoundPage } from '../features/notfound/NotFoundPage';

/** Super admins land on the tenant console; everyone else on their day's follow-ups. */
function Home() {
  const { me } = useAuth();
  return isPlatform(me) ? <Navigate to="/platform/tenants" replace /> : <TodayPage />;
}

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/change-password', element: <ChangePasswordPage /> },
  { path: '/activate', element: <ActivatePage /> },
  // Dev-only showcase of the shared controls and the registry form; not part of production builds.
  ...(import.meta.env.DEV ? [{ path: '/dev/ui', lazy: () => import('../features/dev/UiShowcasePage').then((m) => ({ Component: m.UiShowcasePage })) }] : []),
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <Home /> },
          { path: 'me', element: <MePage /> },
          // Lazy, so the charts library loads only with this page; each section checks its own permission.
          { path: 'performance', lazy: () => import('../features/performance/PerformancePage').then((m) => ({ Component: m.PerformancePage })) },
          {
            element: <RequireAuth permission={PERMS.motorMasterSync} />,
            children: [{ path: 'platform/masters', element: <DirectoryOutlet />, children: [
              { index: true, element: <MastersDirectory /> },
              { path: ':master', element: <MasterCatalogPage /> },
            ] }],
          },
          {
            element: <RequireAuth permission={PERMS.leadRead} />,
            children: [
              { path: 'customers', element: <CustomersPage /> },
              { path: 'customers/:customerId', element: <Customer360Page /> },
              // The detail opens as a sheet over the list, like brocore's current lead view.
              { path: 'leads', element: <LeadListPage />, children: [{ path: ':leadId', element: <LeadDetailSheet /> }] },
            ],
          },
          {
            element: <RequireAuth permission={PERMS.leadCreate} />,
            children: [{ path: 'leads/new', element: <CaptureLeadPage /> }],
          },
          {
            element: <RequireAuth permission={PERMS.caseRead} />,
            // One page for the form and its review, so the form and its autosave stay alive between them.
            children: [
              { path: 'cases/:caseId', element: <CasePage />, children: [{ path: 'review', element: null }] },
              // The operations queue; a case opens as a sheet over it (agents see their own proposals here).
              { path: 'proposals', element: <CaseQueuePage />, children: [{ path: ':caseId', element: <CaseSheet /> }] },
            ],
          },
          {
            element: <RequireAuth permission={PERMS.policyRead} />,
            // Search stays in the URL; a policy opens as a sheet over the list, so its link can be shared.
            children: [{ path: 'policies', element: <PolicyListPage />, children: [{ path: ':policyId', element: <PolicySheet /> }] }],
          },
          {
            element: <RequireAuth anyOf={[PERMS.endorsementRaise, PERMS.endorsementAssign, PERMS.policyRead]} />,
            children: [
              { path: 'endorsements', element: <EndorsementsPage /> },
              { path: 'endorsements/:endorsementId', element: <EndorsementPage /> },
            ],
          },
          {
            element: <RequireAuth permission={PERMS.renewalWork} />,
            children: [{ path: 'renewals', element: <RenewalsPage />, children: [{ path: ':itemId', element: <RenewalItemSheet /> }] }],
          },
          {
            element: <RequireAuth anyOf={[PERMS.claimRead, PERMS.claimReport]} />,
            children: [
              { path: 'claims', element: <ClaimsPage /> },
              { path: 'claims/:claimId', element: <ClaimPage /> },
            ],
          },
          {
            element: <RequireAuth anyOf={[PERMS.claimReport, PERMS.claimHandle]} />,
            children: [
              { path: 'claims/new', element: <ClaimIntakePage /> },
              { path: 'claims/:claimId/intake', element: <ClaimIntakePage /> },
            ],
          },
          {
            element: <RequireAuth anyOf={[PERMS.servicingRequest, PERMS.servicingDecide]} />,
            children: [{ path: 'cancellations', element: <ServicingQueuePage /> }],
          },
          {
            // Operations who only record payments reach it too, as the API allows.
            element: <RequireAuth anyOf={[PERMS.policyRead, PERMS.paymentRecord]} />,
            children: [
              { path: 'payments', element: <PaymentRemindersPage /> },
              { path: 'payment-reminders', element: <Navigate to="/payments" replace /> },
            ],
          },
          {
            element: <RequireAuth permission={PERMS.userRead} />,
            children: [{ path: 'users', element: <UsersPage /> }],
          },
          {
            element: <RequireAuth permission={PERMS.userImport} />,
            children: [{ path: 'users/import', element: <ImportUsersPage /> }],
          },
          {
            path: 'setup',
            element: <SetupLayout />,
            children: [
              { index: true, element: <SetupDirectory /> },
              {
                element: <RequireAuth permission={PERMS.entityRead} />,
                children: [{ element: <RequireAuth permission={PERMS.entityManage} />, children: [{ path: 'entities/new', element: <EntityForm /> }] }],
              },
              { element: <RequireAuth permission={PERMS.entityRead} />, children: [{ path: 'entities', element: <EntitiesPage /> }] },
              {
                element: <RequireAuth permission={PERMS.leadConfigManage} />,
                children: [
                  { path: 'lead-sources', element: <LeadSourcesPage /> },
                  { path: 'campaigns', element: <CampaignsPage /> },
                  { path: 'outcomes', element: <DispositionsPage /> },
                ],
              },
              { element: <RequireAuth permission={PERMS.roleRead} />, children: [{ path: 'roles', element: <RolesPage /> }] },
              { element: <RequireAuth permission={PERMS.brandingManage} />, children: [{ path: 'branding', element: <BrandingPage /> }] },
            ],
          },
          {
            element: <RequireAuth permission={PERMS.tenantRead} />,
            children: [{ path: 'platform/tenants', element: <TenantsPage /> }],
          },
          {
            element: <RequireAuth permission={PERMS.insurerManage} />,
            children: [{ path: 'platform/insurers', element: <InsurersPage /> }],
          },
          {
            element: <RequireAuth permission={PERMS.lobManage} />,
            children: [{ path: 'platform/lobs', element: <LinesOfBusinessPage /> }],
          },
          {
            element: <RequireAuth permission={PERMS.endorsementReasons} />,
            children: [{ path: 'platform/endorsement-reasons', element: <EndorsementReasonsPage /> }],
          },
          {
            element: <RequireAuth permission={PERMS.opsRead} />,
            children: [{ path: 'platform/ops', element: <OpsPage /> }],
          },
          {
            element: <RequireAuth permission={PERMS.usageRead} />,
            children: [{ path: 'platform/usage', element: <UsagePage /> }],
          },
          {
            element: <RequireAuth permission={PERMS.fieldRegistryRead} />,
            children: [{ path: 'platform/field-registry', element: <FieldRegistryPage /> }],
          },
          // Unknown paths (tenant app and platform console alike): signed-out users sign in first, then land here.
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);

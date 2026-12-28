import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Account } from "@/features/accounts/account-api";
import { ROLE_NAMES } from "@/features/client-area/roles";
import RowMenu from "@/features/jobs/page/row-menu";

const STATUS = { active: "Active", invited: "Invited", disabled: "Disabled" };

type Action = (account: Account) => void;
type Props = { accounts: Account[]; onEdit: Action; onLink: Action; onOpenAs: Action };

export default function AccountTable({ accounts, onEdit, onLink, onOpenAs }: Props) {
  if (!accounts.length) return <p className="py-10 text-center text-muted-foreground">No account found.</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Person</TableHead>
          <TableHead>Company</TableHead>
          <TableHead>Role</TableHead>
          <TableHead>Projects</TableHead>
          <TableHead>Status</TableHead>
          <TableHead><span className="sr-only">Actions</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {accounts.map((account) => (
          <TableRow key={account.id}>
            <TableCell className="whitespace-normal">
              <p className="font-medium">{account.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{account.email}</p>
            </TableCell>
            <TableCell className="whitespace-normal">{account.company || (account.role === "lite_user" ? "Not given" : "Partner")}</TableCell>
            <TableCell>{ROLE_NAMES[account.role]}</TableCell>
            <TableCell>{account.role === "client_admin" ? "All of the company" : account.role === "lite_user" ? "Wizard Lite only" : account.job_ids.length}</TableCell>
            <TableCell>{STATUS[account.status]}</TableCell>
            <TableCell className="text-right">
              <RowMenu
                label={`Actions for ${account.name}`}
                actions={[
                  { label: "Edit", onSelect: () => onEdit(account) },
                  account.status !== "disabled" && { label: "Open as this person", onSelect: () => onOpenAs(account) },
                  account.status !== "disabled" && { label: "New password link", onSelect: () => onLink(account) },
                ]}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

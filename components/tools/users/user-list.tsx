"use client";

import { useI18n } from "@/components/i18n/locale-provider";
import { useReveal } from "@/components/people/use-people";
import type { UserSummary } from "../types";

type UserListProps = {
  users: UserSummary[];
  onSelect?: (user: UserSummary) => void;
};

export const UserList = ({ users, onSelect }: UserListProps) => {
  const { t, fmt } = useI18n();
  const reveal = useReveal();
  if (!users.length)
    return <p className="text-muted-foreground text-sm">{t.card.noPeople}</p>;

  return (
    <div className="max-h-80 overflow-auto rounded-md border">
      <table className="w-full text-xs">
        <thead className="bg-muted sticky top-0">
          <tr>
            <th className="px-2 py-1.5 text-left font-medium">
              {t.user.person}
            </th>
            <th className="px-2 py-1.5 text-left font-medium">{t.user.seat}</th>
            <th className="px-2 py-1.5 text-right font-medium">
              {t.user.hours}
            </th>
            <th className="px-2 py-1.5 text-right font-medium">
              {t.user.cost}
            </th>
            <th className="px-2 py-1.5 text-left font-medium">
              {t.user.lastDay}
            </th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr key={user.userEmail} className="border-t">
              <td className="px-2 py-1">
                <button
                  type="button"
                  className="hover:underline"
                  onClick={() => onSelect?.(user)}
                >
                  {reveal(user.userEmail)}
                </button>
              </td>
              <td className="px-2 py-1">{t.seat.types[user.seatType]}</td>
              <td className="px-2 py-1 text-right tabular-nums">
                {fmt.hours(user.hours)}
              </td>
              <td className="px-2 py-1 text-right tabular-nums">
                {fmt.usd(user.costUsd)}
              </td>
              <td className="px-2 py-1">{user.lastActiveDay ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

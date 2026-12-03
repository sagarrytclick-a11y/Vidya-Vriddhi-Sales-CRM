import type { ILead } from "@/lib/models/Lead";
import type { QueryFilter } from "mongoose";

export type AttentionFilter =
  | "stale"
  | "inactive"
  | "cold"
  | "callback"
  | "hot"
  | "missed";

const OPEN_STATUSES = ["NEW", "NOT_PICKING_CALL", "INTERESTED", "FOLLOW_UP"] as const;

function daysAgo(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function lastActivityBefore(days: number) {
  return { $lt: daysAgo(days) };
}

export function attentionFilter(kind: AttentionFilter): QueryFilter<ILead> {
  switch (kind) {
    case "stale":
      return {
        status: { $in: [...OPEN_STATUSES] },
        $or: [{ lastCalledAt: lastActivityBefore(7) }, { lastCalledAt: null, createdAt: { $lt: daysAgo(7) } }],
      };
    case "inactive":
      return {
        status: { $in: [...OPEN_STATUSES] },
        $or: [{ lastCalledAt: lastActivityBefore(14) }, { lastCalledAt: null, createdAt: { $lt: daysAgo(14) } }],
      };
    case "cold":
      return {
        status: { $in: [...OPEN_STATUSES] },
        $or: [{ lastCalledAt: lastActivityBefore(30) }, { lastCalledAt: null, createdAt: { $lt: daysAgo(30) } }],
      };
    case "callback":
      return { lastCallResult: "Callback requested" };
    case "hot":
      return { status: { $in: ["INTERESTED"] } };
    case "missed": {
      return {
        $or: [
          {
            $expr: {
              $and: [
                { $ne: [{ $ifNull: ["$dealValue", null] }, null] },
                {
                  $gt: [
                    { $ifNull: ["$dealValue", 0] },
                    { $sum: { $ifNull: ["$payments.amount", []] } },
                  ],
                },
              ],
            },
          },
          { assignedTo: { $ne: null }, lastCalledAt: null },
        ],
      };
    }
  }
}

import type { Investment } from "@/types";
import { monetaryAggregate } from "./monetaryAggregate";

export function investmentPosition(asset: Investment) {
  const value = asset.valuationAmount == null ? null : monetaryAggregate([asset.valuationAmount]);
  const cost = asset.totalCost == null ? null : monetaryAggregate([asset.totalCost]);
  const change = cost !== null && value !== null ? monetaryAggregate([value, -cost]) : null;
  const percentage = cost !== null && cost > 0 && change !== null ? (change / cost) * 100 : null;
  return { value, cost, change, percentage };
}

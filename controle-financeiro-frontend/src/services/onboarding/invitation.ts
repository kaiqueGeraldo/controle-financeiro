"use client";
// Same-tab invitation; it never changes a draft or financial state.
let owner: string | null = null;
const listeners = new Set<() => void>();
export const getOnboardingInvite = () => owner;
export const subscribeOnboardingInvite = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export function inviteToOnboarding(email: string) {
  owner = email;
  listeners.forEach(listener => listener());
}
export function dismissOnboardingInvite() {
  owner = null;
  listeners.forEach(listener => listener());
}

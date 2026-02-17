'use client';

import { create } from 'zustand';
import type { Team, TeamMember, Policy, Agent } from '@/lib/types';

interface AppState {
  // Auth
  user: any | null;
  setUser: (user: any | null) => void;

  // Team
  team: Team | null;
  teamMembers: TeamMember[];
  setTeam: (team: Team | null) => void;
  setTeamMembers: (members: TeamMember[]) => void;

  // Policies
  policies: Policy[];
  setPolicies: (policies: Policy[]) => void;

  // Agents
  agents: Agent[];
  setAgents: (agents: Agent[]) => void;

  // UI
  sidebarOpen: boolean;
  toggleSidebar: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  setUser: (user) => set({ user }),

  team: null,
  teamMembers: [],
  setTeam: (team) => set({ team }),
  setTeamMembers: (members) => set({ teamMembers: members }),

  policies: [],
  setPolicies: (policies) => set({ policies }),

  agents: [],
  setAgents: (agents) => set({ agents }),

  sidebarOpen: true,
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
}));

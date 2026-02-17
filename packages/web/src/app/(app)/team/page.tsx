'use client';

import { useEffect, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import type { Team, TeamMember } from '@/lib/types';

export default function TeamPage() {
  const [team, setTeam] = useState<Team | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState('');
  const [teamName, setTeamName] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    loadTeam();
  }, []);

  async function loadTeam() {
    try {
      const supabase = createSupabaseBrowser();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }

      // Get user's team
      const { data: memberData } = await supabase
        .from('team_members')
        .select('team_id, role')
        .eq('user_id', user.id)
        .single();

      if (memberData) {
        const { data: teamData } = await supabase
          .from('teams')
          .select('*')
          .eq('id', memberData.team_id)
          .single();

        if (teamData) {
          setTeam(teamData);
          const { data: membersData } = await supabase
            .from('team_members')
            .select('*')
            .eq('team_id', teamData.id);
          setMembers(membersData ?? []);
        }
      }
    } catch {
      // Supabase not configured
    }
    setLoading(false);
  }

  async function createTeam() {
    if (!teamName) return;
    try {
      const supabase = createSupabaseBrowser();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: newTeam } = await supabase
        .from('teams')
        .insert({ name: teamName })
        .select()
        .single();

      if (newTeam) {
        await supabase.from('team_members').insert({
          team_id: newTeam.id,
          user_id: user.id,
          role: 'admin',
        });
        setTeam(newTeam);
        setShowCreate(false);
        loadTeam();
      }
    } catch (err) {
      console.error('Failed to create team:', err);
    }
  }

  async function inviteMember() {
    if (!inviteEmail || !team) return;
    // In production, this would send an invite email via Supabase
    setInviteEmail('');
  }

  if (loading) {
    return <div className="text-center py-16 text-gray-400">Loading...</div>;
  }

  if (!team) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Team</h1>
        <p className="text-gray-500 mt-1">Create a team to share keyword databases and obfuscation policies</p>

        <div className="mt-8 bg-white rounded-xl border border-gray-200 p-8 text-center max-w-md mx-auto">
          {showCreate ? (
            <div className="space-y-4">
              <input
                type="text"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Team name"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg text-sm"
              />
              <div className="flex gap-3 justify-center">
                <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm text-gray-600">Cancel</button>
                <button
                  onClick={createTeam}
                  disabled={!teamName}
                  className="bg-primary-600 text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-50"
                >
                  Create
                </button>
              </div>
            </div>
          ) : (
            <>
              <p className="text-gray-500 mb-4">You&apos;re not part of a team yet.</p>
              <button
                onClick={() => setShowCreate(true)}
                className="bg-primary-600 text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-primary-700"
              >
                Create a Team
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{team.name}</h1>
          <p className="text-gray-500 mt-1">
            {members.length} member{members.length !== 1 ? 's' : ''} &middot;{' '}
            <span className="capitalize">{team.plan}</span> plan
          </p>
        </div>
      </div>

      {/* Invite */}
      <div className="mt-6 bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900">Invite Member</h2>
        <div className="mt-3 flex gap-3">
          <input
            type="email"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="email@company.com"
            className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <button
            onClick={inviteMember}
            disabled={!inviteEmail}
            className="bg-primary-600 text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-50"
          >
            Invite
          </button>
        </div>
      </div>

      {/* Members list */}
      <div className="mt-6 bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left px-4 py-3 font-medium text-gray-500">User</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">Role</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.user_id} className="border-b border-gray-100">
                <td className="px-4 py-3 text-gray-900">{member.email ?? member.user_id}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    member.role === 'admin' ? 'bg-primary-100 text-primary-700' : 'bg-gray-100 text-gray-700'
                  }`}>
                    {member.role}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

import { describe, expect, it } from 'vitest';
import { computeBalances } from './leaveBalance';
import type { Employee, LeaveEntitlement, LeaveRequest, LeaveType } from './types';

const emp = (over: Partial<Employee> = {}) => ({ id: 'e', start_date: '2020-01-01', end_date: null, employment_type: 'FT', contract_hours_per_week: null, childcare_days: 0, probation_end: null, ...over }) as Employee;
const AL: LeaveType = { code: 'AL', name: 'Annual leave', paid: true, default_days: null, track_balance: true, sort_order: 1 };
const took = (days: number, year: number, status: LeaveRequest['status'] = 'approved') => ({ employee_id: 'e', leave_type: 'AL', start_date: `${year}-03-02`, end_date: `${year}-03-02`, days, status }) as LeaveRequest;
const set = (year: number, days: number | null, carried: number | null = null): LeaveEntitlement => ({ id: String(year), employee_id: 'e', year, leave_type: 'AL', days, carried });
const al = (e: Employee, ents: LeaveEntitlement[], reqs: LeaveRequest[]) => computeBalances(e, 2028, [AL], ents, reqs)[0];

describe('annual leave carried forward', () => {
  it('carries up to 7 unused days into the next year', () => {
    // Joined 2020, so 2027 is the 8th year (20 days). Nothing carried into 2027 by hand. Took 5: 15 unused, 7 carry.
    expect(al(emp(), [set(2027, null, 0)], [took(5, 2027)])).toMatchObject({ own: 20, carried: 7, entitlement: 27, remaining: 27 });
    expect(al(emp(), [set(2027, null, 0)], [took(18, 2027)])).toMatchObject({ carried: 2, entitlement: 22 });
    expect(al(emp(), [set(2027, null, 0)], [took(25, 2027)])).toMatchObject({ carried: 0 });
  });

  it('uses the carried days first, and forfeits what is left of them', () => {
    // 2027: 5 own + 7 carried in (set by hand). Took 4, all from the carried days: the other 3 lapse, and the 5 own carry on.
    expect(al(emp(), [set(2027, 5, 7)], [took(4, 2027)]).carried).toBe(5);
    // Took 10: 7 carried first, then 3 of the 5 own. 2 carry on.
    expect(al(emp(), [set(2027, 5, 7)], [took(10, 2027)]).carried).toBe(2);
  });

  it('can be set by hand, and so can the year itself', () => {
    expect(al(emp(), [set(2028, 10, 3)], [took(1, 2028)])).toMatchObject({ own: 10, carried: 3, entitlement: 13, remaining: 12, custom: true, customCarry: true });
    expect(al(emp(), [set(2028, null, 0)], [])).toMatchObject({ own: 20, carried: 0, custom: false, customCarry: true });
  });

  it("doesn't guess days carried out of a year from before the app", () => {
    expect(al(emp(), [], [took(5, 2027)]).carried).toBe(7); // 2027 is all in the app
    expect(computeBalances(emp(), 2027, [AL], [], []).map((b) => b.carried)).toEqual([0]); // 2026 isn't
  });

  it('carries nothing into the year someone joins', () => {
    expect(al(emp({ start_date: '2028-03-01' }), [], [])).toMatchObject({ carried: 0, own: 12 }); // 14 × 306/366
  });
});

import { describe, expect, it } from 'vitest';
import {
  getAvailableSlots,
  defaultSettings,
  getSalonSessionAvailability,
  recurringBlockForDate,
  resolveSalonCalendarDayAvailability,
  resolveSalonMonthDayAvailability,
} from '../lib/availability';
import type { Booking } from '../types';

const monday = new Date(2026, 7, 24);
const now = new Date(2026, 7, 23, 8, 0);
const booking: Booking = {
  id: 'b1', reference: 'TAM-TEST', category: 'trichology', serviceId: 's1', serviceName: 'Consultation', serviceSnapshot: { id: 's1', name: 'Consultation', category: 'trichology', price: 1000, duration: 60, preparation: 'Prepare' }, extras: [], addressSnapshot: 'Clinic', policyVersion: 'v1', preparationSnapshot: 'Prepare', date: '2026-08-24', startTime: '10:00', endTime: '11:00', totalDuration: 60, subtotal: 1000, amountDueNow: 0, amountPaid: 0, balanceDue: 1000, fullName: 'Test Client', phone: '08000000000', email: 'test@example.com', preferredContact: 'email', concern: 'shedding', hopes: 'Plan', concernDuration: 'Months', priorProfessionalTreatment: 'No', productsTreatments: '', note: '', intakeResponses: {}, policyConsent: true, policyConsentRecord: { accepted: true, version: 'v1', acceptedAt: now.toISOString(), sessionId: 'session', policies: [{ id: 'appointments', title: 'Appointment-only care', summary: 'Appointments must be booked in advance.', version: 1 }] }, paymentMode: 'clinic', paymentStatus: 'not-required', status: 'confirmed', internalNotes: '', createdAt: now.toISOString(), followUpDue: false
};

describe('availability calculation', () => {
  it('includes fixed deposit in the default enabled payment choices', () => {
    expect(defaultSettings.payment.enabledModes).toContain('deposit_fixed');
  });

  it('closes Sunday', () => expect(getAvailableSlots(new Date(2026, 7, 23), 60, defaultSettings, [], new Date(2026, 7, 20))).toEqual([]));
  it('closes a fully blocked date', () => expect(getAvailableSlots(monday, 60, { ...defaultSettings, blockedPeriods: [{ id: 'x', date: '2026-08-24', reason: 'Closed' }] }, [], now)).toEqual([]));
  it('closes trichology availability on a recurring weekday block', () => {
    const settings = {
      ...defaultSettings,
      minimumNoticeHours: 0,
      recurringBlocks: [
        { id: 'weekday-1', weekday: 1, reason: 'Weekly closure' },
      ],
    };
    expect(getAvailableSlots(monday, 60, settings, [], now)).toEqual([]);
    expect(
      getAvailableSlots(new Date(2026, 7, 25), 60, settings, [], now).length,
    ).toBeGreaterThan(0);
  });
  it('removes only overlapping trichology times for a timed recurring block', () => {
    const settings = {
      ...defaultSettings,
      minimumNoticeHours: 0,
      recurringBlocks: [
        {
          id: 'weekday-1',
          weekday: 1,
          start: '10:00',
          end: '11:00',
          reason: 'Weekly meeting',
        },
      ],
    };
    const slots = getAvailableSlots(monday, 60, settings, [], now);
    expect(slots).not.toContain('09:00');
    expect(slots).not.toContain('10:00');
    expect(slots).toContain('11:00');
  });
  it('resolves the customer-facing reason for a recurring weekday block', () => {
    expect(
      recurringBlockForDate(monday, [
        { id: 'weekday-1', weekday: 1, reason: 'Team development' },
      ]),
    ).toMatchObject({ reason: 'Team development' });
  });
  it('removes overlapping partial blocks', () => {
    const slots = getAvailableSlots(monday, 60, { ...defaultSettings, minimumNoticeHours: 0, blockedPeriods: [{ id: 'x', date: '2026-08-24', start: '09:30', end: '11:00', reason: 'Meeting' }] }, [], now);
    expect(slots).not.toContain('09:00'); expect(slots).not.toContain('10:00'); expect(slots).toContain('11:00');
  });
  it('honours minimum notice', () => {
    const sameDayNow = new Date('2026-08-24T08:15:00.000Z');
    const slots = getAvailableSlots(monday, 45, { ...defaultSettings, minimumNoticeHours: 4 }, [], sameDayNow);
    expect(slots[0]).toBe('13:30');
  });
  it('accounts for duration, buffer and existing bookings', () => {
    const slots = getAvailableSlots(monday, 60, { ...defaultSettings, minimumNoticeHours: 0, bufferMinutes: 15 }, [booking], now);
    expect(slots).not.toContain('09:00'); expect(slots).not.toContain('09:30'); expect(slots).not.toContain('11:00'); expect(slots).toContain('11:30');
  });
});

describe('salon session capacity', () => {
  it('starts each open session with three spaces', () => {
    const sessions = getSalonSessionAvailability(
      monday,
      { ...defaultSettings, minimumNoticeHours: 0 },
      [],
      now,
    );
    expect(sessions.map((session) => session.remaining)).toEqual([3, 3, 3]);
    expect(sessions.every((session) => session.available)).toBe(true);
  });

  it('closes every Salon session on a recurring weekday block', () => {
    const sessions = getSalonSessionAvailability(
      monday,
      {
        ...defaultSettings,
        minimumNoticeHours: 0,
        recurringBlocks: [
          { id: 'weekday-1', weekday: 1, reason: 'Weekly closure' },
        ],
      },
      [],
      now,
    );
    expect(sessions.every((session) => !session.available)).toBe(true);
  });

  it('closes only an overlapping Salon session for a timed recurring block', () => {
    const sessions = getSalonSessionAvailability(
      monday,
      {
        ...defaultSettings,
        minimumNoticeHours: 0,
        recurringBlocks: [
          {
            id: 'weekday-1',
            weekday: 1,
            start: '10:00',
            end: '11:00',
            reason: 'Weekly meeting',
          },
        ],
      },
      [],
      now,
    );
    expect(sessions.map((session) => session.available)).toEqual([
      false,
      true,
      true,
    ]);
  });

  it('subtracts bookings from the matching session only', () => {
    const salonBooking: Booking = {
      ...booking,
      id: 'salon-1',
      category: 'salon',
      startTime: '09:00',
      endTime: '12:00',
    };
    const sessions = getSalonSessionAvailability(
      monday,
      { ...defaultSettings, minimumNoticeHours: 0 },
      [salonBooking],
      now,
    );
    expect(sessions.map((session) => session.remaining)).toEqual([2, 3, 3]);
  });

  it('disables a full session while leaving other sessions selectable', () => {
    const fullMorning = Array.from({ length: 3 }, (_, index) => ({
      ...booking,
      id: `salon-${index}`,
      category: 'salon' as const,
      startTime: '09:00',
      endTime: '12:00',
    }));
    const sessions = getSalonSessionAvailability(
      monday,
      { ...defaultSettings, minimumNoticeHours: 0 },
      fullMorning,
      now,
    );
    expect(sessions[0]).toMatchObject({ remaining: 0, available: false });
    expect(sessions[1]).toMatchObject({ remaining: 3, available: true });
  });
});

describe('salon calendar day states', () => {
  const openSessions = [
    { capacity: 3, occupied: 0, blocked: false, meetsNotice: true },
    { capacity: 3, occupied: 0, blocked: false, meetsNotice: true },
    { capacity: 3, occupied: 0, blocked: false, meetsNotice: true },
  ];

  it('keeps a date available when only one Salon place is booked', () => {
    expect(
      resolveSalonMonthDayAvailability(true, [
        { ...openSessions[0], occupied: 1 },
        openSessions[1],
        openSessions[2],
      ]),
    ).toEqual({ remaining: 8, status: 'available' });
  });

  it('does not call remaining same-day capacity booked after the notice window', () => {
    expect(
      resolveSalonMonthDayAvailability(
        true,
        openSessions.map((session) => ({ ...session, meetsNotice: false })),
      ),
    ).toEqual({ remaining: 0, status: 'unavailable' });
  });

  it('labels a date booked only when all configured places are occupied', () => {
    expect(
      resolveSalonMonthDayAvailability(
        true,
        openSessions.map((session) => ({ ...session, occupied: 3 })),
      ),
    ).toEqual({ remaining: 0, status: 'booked' });
  });

  it('labels an open date with no remaining capacity as booked', () => {
    expect(resolveSalonCalendarDayAvailability(true, 0)).toEqual({
      remaining: 0,
      status: 'booked',
    });
  });

  it('uses the public reason for a full-day booking block', () => {
    expect(
      resolveSalonCalendarDayAvailability(true, 9, ' Team training '),
    ).toEqual({
      remaining: 0,
      status: 'blocked',
      reason: 'Team training',
    });
  });

  it('does not mislabel a legacy full-day block as booked', () => {
    expect(
      resolveSalonCalendarDayAvailability(true, 0, undefined, true),
    ).toEqual({
      remaining: 0,
      status: 'blocked',
      reason: 'Closed',
    });
  });
});

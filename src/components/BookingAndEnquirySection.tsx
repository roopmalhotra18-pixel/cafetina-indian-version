import { useState } from 'react';
import { Calendar, CheckCircle2, Star } from 'lucide-react';
import type { SheetAppendInstruction } from '../App.tsx';
import type { EnquiryRecord, FeedbackRecord, ReservationRecord } from '../types/cafetina.ts';

interface BookingAndEnquirySectionProps {
  feedbackList: FeedbackRecord[];
  onReservationCreated: (
    res: ReservationRecord,
    meta?: { sheetAppends?: SheetAppendInstruction[]; appsScriptRelayed?: boolean }
  ) => Promise<boolean> | void;
  onEnquiryCreated: (
    enq: EnquiryRecord,
    meta?: { sheetAppends?: SheetAppendInstruction[]; appsScriptRelayed?: boolean }
  ) => Promise<boolean> | void;
  onFeedbackCreated: (
    fb: FeedbackRecord,
    meta?: { sheetAppends?: SheetAppendInstruction[]; appsScriptRelayed?: boolean }
  ) => Promise<boolean> | void;
}

export function BookingAndEnquirySection({
  feedbackList,
  onReservationCreated,
  onEnquiryCreated,
  onFeedbackCreated,
}: BookingAndEnquirySectionProps) {
  const [resForm, setResForm] = useState({
    guestName: '',
    phone: '',
    email: '',
    date: new Date().toISOString().slice(0, 10),
    timeSlot: '19:30',
    partySize: 4,
    seatingPreference: 'Courtyard' as ReservationRecord['seatingPreference'],
    specialRequests: '',
  });
  const [resSaving, setResSaving] = useState(false);
  const [resSuccess, setResSuccess] = useState<{
    record: ReservationRecord;
    sheetSynced: boolean;
  } | null>(null);
  const [resError, setResError] = useState<string | null>(null);

  const [rightTab, setRightTab] = useState<'enquiry' | 'feedback'>('enquiry');

  const [enqForm, setEnqForm] = useState({
    name: '',
    email: '',
    phone: '',
    enquiryType: 'Private Dining' as EnquiryRecord['enquiryType'],
    guests: 25,
    eventDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    message: '',
  });
  const [enqSaving, setEnqSaving] = useState(false);
  const [enqSuccess, setEnqSuccess] = useState<string | null>(null);
  const [enqError, setEnqError] = useState<string | null>(null);

  const [fbForm, setFbForm] = useState({
    guestName: '',
    rating: 5,
    favoriteDish: 'Paneer Butter Masala',
    comment: '',
  });
  const [fbSaving, setFbSaving] = useState(false);
  const [fbSuccess, setFbSuccess] = useState<string | null>(null);
  const [fbError, setFbError] = useState<string | null>(null);

  const handleReserveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResError(null);
    setResSuccess(null);
    setResSaving(true);
    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(resForm),
      });
      const data = (await res.json()) as {
        reservation?: ReservationRecord;
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
        error?: string;
      };
      if (!res.ok || !data.reservation) {
        throw new Error(data.error || 'Could not confirm reservation');
      }
      const synced = await onReservationCreated(data.reservation, {
        sheetAppends: data.sheetAppends,
        appsScriptRelayed: data.appsScriptRelayed,
      });
      setResSuccess({ record: data.reservation, sheetSynced: Boolean(synced) });
      setResForm((prev) => ({ ...prev, guestName: '', phone: '', email: '', specialRequests: '' }));
    } catch (err) {
      setResError(err instanceof Error ? err.message : 'Reservation failed');
    } finally {
      setResSaving(false);
    }
  };

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnqError(null);
    setEnqSuccess(null);
    setEnqSaving(true);
    try {
      const res = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(enqForm),
      });
      const data = (await res.json()) as {
        enquiry?: EnquiryRecord;
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
        error?: string;
      };
      if (!res.ok || !data.enquiry) {
        throw new Error(data.error || 'Failed to submit enquiry');
      }
      const synced = await onEnquiryCreated(data.enquiry, {
        sheetAppends: data.sheetAppends,
        appsScriptRelayed: data.appsScriptRelayed,
      });
      setEnqSuccess(
        synced
          ? 'Enquiry synced live to Google Sheets and CAFETINA CRM. Our hospitality team will reply shortly.'
          : 'Enquiry recorded in CAFETINA CRM. Our hospitality team will reply shortly.'
      );
      setEnqForm((prev) => ({ ...prev, name: '', email: '', phone: '', message: '' }));
    } catch (err) {
      setEnqError(err instanceof Error ? err.message : 'Submission error');
    } finally {
      setEnqSaving(false);
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFbSuccess(null);
    setFbError(null);
    setFbSaving(true);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fbForm),
      });
      const data = (await res.json()) as {
        feedback?: FeedbackRecord;
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
        error?: string;
      };
      if (!res.ok || !data.feedback) {
        throw new Error(data.error || 'Could not save feedback');
      }
      const synced = await onFeedbackCreated(data.feedback, {
        sheetAppends: data.sheetAppends,
        appsScriptRelayed: data.appsScriptRelayed,
      });
      setFbSuccess(
        synced
          ? 'Thank you! Your feedback has been published and synced to Google Sheets.'
          : 'Thank you for sharing your moment at CAFETINA.'
      );
      setFbForm({ guestName: '', rating: 5, favoriteDish: 'Masala Chai', comment: '' });
    } catch (err) {
      setFbError(err instanceof Error ? err.message : 'Could not publish feedback.');
    } finally {
      setFbSaving(false);
    }
  };

  return (
    <section
      id="reserve"
      className="bg-[#EFE7D8] text-[#1B1815] border-t border-[#1B1815]/10 py-20"
    >
      <div className="mx-auto max-w-[1360px] px-6 lg:px-10">
        {/* Verified Guest Voices Strip */}
        <div className="mb-14 grid gap-6 border-b border-[#1B1815]/12 pb-12 lg:grid-cols-3">
          {feedbackList.slice(0, 3).map((fb) => (
            <blockquote
              key={fb.id}
              className="flex flex-col justify-between rounded-xl border border-[#1B1815]/12 bg-[#FAF6F0] p-6"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-[#D95D24]">
                  <span className="font-mono font-medium">{fb.favoriteDish}</span>
                  <span className="flex items-center gap-1 font-mono tabular-nums text-[#1B1815]">
                    <Star className="h-3.5 w-3.5 fill-[#E0A12C] text-[#E0A12C]" aria-hidden="true" />
                    {fb.rating}.0
                  </span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[#1B1815]/85">
                  &ldquo;{fb.comment}&rdquo;
                </p>
              </div>
              <footer className="mt-4 pt-3 border-t border-[#1B1815]/10 text-xs text-[#1B1815]/60">
                <span className="font-semibold text-[#1B1815]">{fb.guestName}</span>
                <span aria-hidden="true"> · </span>
                <span>{fb.visitDate}</span>
              </footer>
            </blockquote>
          ))}
        </div>

        {/* Two-Column Reservation & Enquiry Studio */}
        <div className="grid items-stretch gap-8 lg:grid-cols-12">
          {/* Left Column: Table Reservations */}
          <div className="rounded-2xl border border-[#1B1815]/12 bg-[#FAF6F0] p-6 sm:p-8 lg:col-span-6">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#D95D24]">
              <Calendar className="h-4 w-4" aria-hidden="true" />
              <span>Table Reservations</span>
            </div>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#1B1815]">
              Reserve Your Table
            </h2>
            <p className="mt-2 text-sm text-[#1B1815]/70">
              Instant confirmation logged directly to CAFETINA Reservations &amp; Google Sheets.
            </p>

            {resSuccess && (
              <div className="mt-5 rounded-xl border border-[#4F6339] bg-[#4F6339]/10 p-4 text-sm text-[#1B1815]">
                <div className="flex items-center gap-2 font-semibold text-[#4F6339]">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    Confirmed · {resSuccess.record.bookingRef}
                    {resSuccess.sheetSynced ? ' · Synced to Google Sheets' : ''}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#1B1815]/80">
                  {resSuccess.record.guestName} · Party of {resSuccess.record.partySize} on{' '}
                  {resSuccess.record.date} at {resSuccess.record.timeSlot} (
                  {resSuccess.record.seatingPreference}).
                </p>
              </div>
            )}

            <form onSubmit={handleReserveSubmit} className="mt-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#1B1815]/75 mb-1.5">
                    Guest Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={resForm.guestName}
                    onChange={(e) => setResForm({ ...resForm, guestName: e.target.value })}
                    placeholder="e.g. Priya Sharma"
                    className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3.5 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1B1815]/75 mb-1.5">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={resForm.phone}
                    onChange={(e) => setResForm({ ...resForm, phone: e.target.value })}
                    placeholder="+91 98200 12345"
                    className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3.5 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-[#1B1815]/75 mb-1.5">Date</label>
                  <input
                    type="date"
                    required
                    value={resForm.date}
                    onChange={(e) => setResForm({ ...resForm, date: e.target.value })}
                    className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1B1815]/75 mb-1.5">Time</label>
                  <select
                    value={resForm.timeSlot}
                    onChange={(e) => setResForm({ ...resForm, timeSlot: e.target.value })}
                    className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                  >
                    <option value="09:30">09:30 AM · Breakfast</option>
                    <option value="12:30">12:30 PM · Lunch</option>
                    <option value="16:30">04:30 PM · High Chai</option>
                    <option value="19:30">07:30 PM · Dinner</option>
                    <option value="21:00">09:00 PM · Late Dinner</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1B1815]/75 mb-1.5">Guests</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={resForm.partySize}
                    onChange={(e) => setResForm({ ...resForm, partySize: Number(e.target.value) })}
                    className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3 py-2.5 font-mono text-sm tabular-nums text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#1B1815]/75 mb-1.5">
                    Seating Zone
                  </label>
                  <select
                    value={resForm.seatingPreference}
                    onChange={(e) =>
                      setResForm({
                        ...resForm,
                        seatingPreference: e.target.value as ReservationRecord['seatingPreference'],
                      })
                    }
                    className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                  >
                    <option value="Courtyard">Sunlit Courtyard</option>
                    <option value="Chef Counter">Chef Chaat &amp; Chai Counter</option>
                    <option value="Main Hall">Main Dining Hall</option>
                    <option value="Rooftop">Evening Terrace</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1B1815]/75 mb-1.5">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={resForm.email}
                    onChange={(e) => setResForm({ ...resForm, email: e.target.value })}
                    placeholder="guest@example.com"
                    className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3.5 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1B1815]/75 mb-1.5">
                  Special Requests / Occasion
                </label>
                <input
                  type="text"
                  value={resForm.specialRequests}
                  onChange={(e) => setResForm({ ...resForm, specialRequests: e.target.value })}
                  placeholder="Jain options, birthday dessert, quiet corner..."
                  className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3.5 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                />
              </div>

              {resError && (
                <p role="alert" className="text-xs font-medium text-[#C63D2F]">
                  {resError}
                </p>
              )}

              <button
                type="submit"
                disabled={resSaving}
                className="w-full rounded-lg bg-[#D95D24] py-3 text-sm font-semibold text-[#FAF6F0] transition-colors hover:bg-[#c24f1b] disabled:opacity-60 cursor-pointer"
              >
                {resSaving ? 'Confirming Table...' : 'Confirm Table Reservation'}
              </button>
            </form>
          </div>

          {/* Right Column: Enquiries & Guest Feedback */}
          <div
            id="enquire"
            className="flex flex-col justify-between rounded-2xl border border-[#1B1815]/12 bg-[#FAF6F0] p-6 sm:p-8 lg:col-span-6"
          >
            <div>
              <div className="flex items-center justify-between gap-4 border-b border-[#1B1815]/10 pb-4">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1B1815]">
                  {rightTab === 'enquiry' ? 'Events & Enquiries' : 'Share Guest Feedback'}
                </h2>
                <div className="flex rounded-lg bg-[#EFE7D8] p-1">
                  <button
                    type="button"
                    onClick={() => setRightTab('enquiry')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                      rightTab === 'enquiry'
                        ? 'bg-[#1B1815] text-[#FAF6F0]'
                        : 'text-[#1B1815]/70 hover:text-[#1B1815]'
                    }`}
                  >
                    Enquiries
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('feedback')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                      rightTab === 'feedback'
                        ? 'bg-[#1B1815] text-[#FAF6F0]'
                        : 'text-[#1B1815]/70 hover:text-[#1B1815]'
                    }`}
                  >
                    Leave Feedback
                  </button>
                </div>
              </div>

              {rightTab === 'enquiry' ? (
                <form onSubmit={handleEnquirySubmit} className="mt-6 space-y-4">
                  <p className="text-sm text-[#1B1815]/70">
                    Host private tastings, office breakfast boxes, or bespoke chaat &amp; chai
                    catering.
                  </p>

                  {enqSuccess && (
                    <div className="rounded-lg border border-[#4F6339] bg-[#4F6339]/10 p-3 text-xs text-[#4F6339] font-medium">
                      {enqSuccess}
                    </div>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={enqForm.name}
                      onChange={(e) => setEnqForm({ ...enqForm, name: e.target.value })}
                      placeholder="Full Name *"
                      className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3.5 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                    />
                    <input
                      type="email"
                      required
                      value={enqForm.email}
                      onChange={(e) => setEnqForm({ ...enqForm, email: e.target.value })}
                      placeholder="Email Address *"
                      className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3.5 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <select
                      value={enqForm.enquiryType}
                      onChange={(e) =>
                        setEnqForm({
                          ...enqForm,
                          enquiryType: e.target.value as EnquiryRecord['enquiryType'],
                        })
                      }
                      className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                    >
                      <option value="Private Dining">Private Dining</option>
                      <option value="Catering">Outdoor Catering</option>
                      <option value="Corporate Event">Corporate Event</option>
                      <option value="General">General Enquiry</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={enqForm.guests}
                      onChange={(e) => setEnqForm({ ...enqForm, guests: Number(e.target.value) })}
                      placeholder="Guests"
                      className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3.5 py-2.5 font-mono text-sm tabular-nums text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                    />
                    <input
                      type="date"
                      value={enqForm.eventDate}
                      onChange={(e) => setEnqForm({ ...enqForm, eventDate: e.target.value })}
                      className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                    />
                  </div>

                  <input
                    type="tel"
                    value={enqForm.phone}
                    onChange={(e) => setEnqForm({ ...enqForm, phone: e.target.value })}
                    placeholder="Phone Number"
                    className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3.5 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                  />

                  <textarea
                    required
                    rows={3}
                    value={enqForm.message}
                    onChange={(e) => setEnqForm({ ...enqForm, message: e.target.value })}
                    placeholder="Tell us about your event menu preferences or question..."
                    className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3.5 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                  />

                  {enqError && (
                    <p role="alert" className="text-xs font-medium text-[#C63D2F]">
                      {enqError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={enqSaving}
                    className="w-full rounded-lg bg-[#1B1815] py-3 text-sm font-semibold text-[#FAF6F0] transition-colors hover:bg-[#D95D24] disabled:opacity-60 cursor-pointer"
                  >
                    {enqSaving ? 'Sending Enquiry...' : 'Submit Customer Enquiry'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleFeedbackSubmit} className="mt-6 space-y-4">
                  <p className="text-sm text-[#1B1815]/70">
                    Share your favorite dish and dining experience—logged straight to CAFETINA
                    Feedback.
                  </p>

                  {fbSuccess && (
                    <div className="rounded-lg border border-[#4F6339] bg-[#4F6339]/10 p-3 text-xs text-[#4F6339] font-medium">
                      {fbSuccess}
                    </div>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={fbForm.guestName}
                      onChange={(e) => setFbForm({ ...fbForm, guestName: e.target.value })}
                      placeholder="Your Name *"
                      className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3.5 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={fbForm.favoriteDish}
                      onChange={(e) => setFbForm({ ...fbForm, favoriteDish: e.target.value })}
                      placeholder="Favorite Dish"
                      className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3.5 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#1B1815]/75 mb-1.5">
                      Rating
                    </label>
                    <div className="flex gap-2">
                      {[5, 4, 3, 2, 1].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setFbForm({ ...fbForm, rating: r })}
                          className={`rounded-lg px-3.5 py-2 font-mono text-xs font-semibold cursor-pointer ${
                            fbForm.rating === r
                              ? 'bg-[#E0A12C] text-[#1B1815]'
                              : 'bg-white text-[#1B1815]/75 border border-[#1B1815]/15'
                          }`}
                        >
                          {r} ★
                        </button>
                      ))}
                    </div>
                  </div>

                  <textarea
                    required
                    rows={4}
                    value={fbForm.comment}
                    onChange={(e) => setFbForm({ ...fbForm, comment: e.target.value })}
                    placeholder="What stood out during your visit?"
                    className="w-full rounded-lg border border-[#1B1815]/15 bg-white px-3.5 py-2.5 text-sm text-[#1B1815] focus:border-[#D95D24] focus:outline-none"
                  />

                  {fbError && (
                    <p role="alert" className="text-xs font-medium text-[#C63D2F]">
                      {fbError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={fbSaving}
                    className="w-full rounded-lg bg-[#1B1815] py-3 text-sm font-semibold text-[#FAF6F0] transition-colors hover:bg-[#D95D24] disabled:opacity-60 cursor-pointer"
                  >
                    {fbSaving ? 'Publishing...' : 'Publish Feedback'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

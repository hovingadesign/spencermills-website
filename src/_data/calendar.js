import ical from 'node-ical';
import rrule from 'rrule';
const { RRule } = rrule;

export default async function() {
  const CALENDAR_ICS_URL = 'https://outlook.office365.com/owa/calendar/538c36847685491abca604bee38d38cd@smopc.org/4c45c9f7638a4d698f37daa720157be74879970629639563496/calendar.ics';

  try {
    console.log('Fetching calendar events from ICS feed...');
    const events = await ical.async.fromURL(CALENDAR_ICS_URL);

    // Calculate date range (next 21 days)
    const now = new Date();
    const lookaheadEnd = new Date(now.getTime() + (21 * 24 * 60 * 60 * 1000));

    const eventList = [];

    const fmt = (d, isAllDay) => isAllDay
      ? d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Detroit' })
      : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Detroit' });

    const isCancelled = (e) => (e.status || '').toUpperCase() === 'CANCELLED';

    const pushEvent = (e, start, end) => {
      if (isCancelled(e)) return;
      if (start < now || start > lookaheadEnd) return;
      const isAllDay = e.datetype === 'date';
      eventList.push({
        title: e.summary || 'Untitled Event',
        start,
        end,
        location: e.location || null,
        description: e.description || null,
        isAllDay,
        formattedDateTime: fmt(start, isAllDay)
      });
    };

    for (const event of Object.values(events)) {
      if (event.type !== 'VEVENT') continue;
      if (!event.start) continue;

      if (!event.rrule) {
        pushEvent(event, event.start, event.end);
        continue;
      }

      // Recurring series: skip deleted occurrences (EXDATE) and apply
      // per-occurrence edits (RECURRENCE-ID overrides).
      try {
        const exdates = event.exdate || {};
        const overrides = event.recurrences || {};
        const duration = event.end ? event.end.getTime() - event.start.getTime() : 0;

        for (const date of event.rrule.between(now, lookaheadEnd, true)) {
          const key = date.toISOString();
          if (exdates[key]) continue;
          if (overrides[key]) continue; // handled below
          pushEvent(event, date, new Date(date.getTime() + duration));
        }

        // Overrides may have moved into (or out of) the window; dedupe the
        // dual date/ISO keys node-ical stores them under.
        for (const o of new Set(Object.values(overrides))) {
          if (!o.start) continue;
          pushEvent({ ...event, ...o }, o.start, o.end);
        }
      } catch (err) {
        console.warn(`Error processing recurring event: ${event.summary}`, err.message);
      }
    }

    // Sort by start date and limit to next 4 events
    const sortedEvents = eventList
      .sort((a, b) => a.start - b.start)
      .slice(0, 4);

    console.log(`✓ Loaded ${sortedEvents.length} upcoming events`);

    // Debug output
    sortedEvents.forEach(e => {
      console.log(`  - ${e.title}: ${e.start.toISOString()} (all-day: ${e.isAllDay})`);
    });

    return sortedEvents;

  } catch (error) {
    console.error('Error fetching calendar:', error.message);
    return [];
  }
};

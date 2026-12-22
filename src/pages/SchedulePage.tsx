import { useEffect, useState } from 'react';
import { deleteClass, deleteReminder, getClasses, getReminders, getSettings, saveClass, saveReminder, saveSettings, saveTimetable, type Settings } from '../lib/api';
import { isApp } from '../lib/native';
import { sendWidgetClasses } from '../lib/widget';
import { askForNotifications, notificationsAllowed, syncNotifications, type ClassRow, type Reminder } from '../lib/notify';
import { DAY_NAMES, readTimetable, todayIso, type Timetable } from '../lib/timetable';
import { unitLabel } from '../lib/units';
import { ErrorNote, Head, Icon, Sheet, UnitSelect } from '../components/ui';

const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SchedulePage() {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [draft, setDraft] = useState<Timetable | null>(null);
  const [reading, setReading] = useState(false);
  const [editing, setEditing] = useState<Partial<ClassRow> | null>(null);
  const [newReminder, setNewReminder] = useState<Omit<Reminder, 'id'> | null>(null);

  const load = async () => {
    try {
      const [r, c, s] = await Promise.all([getReminders(), getClasses(), getSettings()]);
      setReminders(r);
      setClasses(c);
      setSettings(s);
      sendWidgetClasses(c);
      setAllowed(await notificationsAllowed());
      await syncNotifications(r, c, s.class_digest_time, s.notify_classes);
    } catch (e) {
      setError(e);
    }
  };
  useEffect(() => {
    load();
  }, []);

  const allow = async () => {
    setAllowed(await askForNotifications());
    await load();
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    setError(null);
    try {
      const found = await readTimetable(file);
      if (!found.classes.length) setError(new Error("Couldn't find classes in that file. Add them by hand below, or send me the file so I can teach Tayad its layout."));
      else setDraft(found);
    } catch (e) {
      setError(e);
    } finally {
      setReading(false);
    }
  };

  return (
    <div className="page">
      <Head title="Schedule" />
      <ErrorNote error={error} />
      {allowed === false && (
        <div className="banner">
          <Icon name="bell" />
          <span style={{ flex: 1 }} className="small">
            Allow notifications so reading times ring and you get tomorrow's classes the night before.
            {isApp && ' On Android you may also be asked to allow “Alarms & reminders” so they arrive on time.'}
          </span>
          <button className="btn small primary" onClick={allow}>Allow</button>
        </div>
      )}

      <h2>Reading times</h2>
      <div className="stack">
        {reminders.map((r) => (
          <div key={r.id} className="folder-row">
            <span className="big-time">{r.at_time}</span>
            <span style={{ flex: 1 }}>
              <strong>{r.label}</strong>
              <span className="file-facts">{r.days.length === 7 ? 'Every day' : r.days.map((d) => SHORT[d]).join(', ')}{r.unit ? `, ${unitLabel(r.unit)}` : ''}</span>
            </span>
            <label className="switch">
              <input type="checkbox" checked={r.enabled} onChange={async (e) => (await saveReminder({ ...r, enabled: e.target.checked }), load())} />
              <span />
            </label>
            <button className="icon-btn" aria-label="Delete" onClick={async () => (await deleteReminder(r.id), load())}>
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
        {newReminder ? (
          <div className="card stack">
            <label className="field">
              Name
              <input value={newReminder.label} onChange={(e) => setNewReminder({ ...newReminder, label: e.target.value })} />
            </label>
            <div className="field">
              Days
              <div className="chips">
                {SHORT.map((d, i) => (
                  <button key={d} type="button" className={newReminder.days.includes(i) ? 'on' : ''} onClick={() => setNewReminder({ ...newReminder, days: newReminder.days.includes(i) ? newReminder.days.filter((x) => x !== i) : [...newReminder.days, i].sort() })}>
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid cols-2">
              <label className="field">
                Time
                <input type="time" value={newReminder.at_time} onChange={(e) => setNewReminder({ ...newReminder, at_time: e.target.value })} />
              </label>
              <label className="field">
                What to read (optional)
                <UnitSelect value={newReminder.unit} onChange={(u) => setNewReminder({ ...newReminder, unit: u })} allowNone />
              </label>
            </div>
            <div className="row">
              <button className="btn primary" disabled={!newReminder.days.length} onClick={async () => (await saveReminder(newReminder), setNewReminder(null), load(), allowed === false && allow())}>Save</button>
              <button className="btn" onClick={() => setNewReminder(null)}>Cancel</button>
            </div>
          </div>
        ) : (
          <button className="btn" onClick={() => setNewReminder({ label: 'Reading time', days: [1, 2, 3, 4, 5], at_time: '19:00', unit: null, enabled: true })}>
            <Icon name="plus" size={16} /> Add a reading time
          </button>
        )}
      </div>

      <h2>School timetable</h2>
      {settings && (
        <div className="folder-row" style={{ marginBottom: 12 }}>
          <span style={{ flex: 1 }} >Tell me tomorrow's classes at</span>
          <input type="time" value={settings.class_digest_time} onChange={async (e) => (await saveSettings({ class_digest_time: e.target.value }), load())} style={{ width: 150 }} />
          <label className="switch">
            <input type="checkbox" checked={settings.notify_classes} onChange={async (e) => (await saveSettings({ notify_classes: e.target.checked }), load())} />
            <span />
          </label>
        </div>
      )}

      {draft ? (
        <Draft
          found={draft}
          hasWeek={classes.some((c) => !c.on_date)}
          onCancel={() => setDraft(null)}
          onSave={async (t, replaceWeek) => {
            try {
              await saveTimetable(t, replaceWeek);
              setDraft(null);
              await load();
            } catch (e) {
              setError(e);
            }
          }}
        />
      ) : (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <label className="btn primary">
              {reading ? 'Reading…' : 'Import from Word or PDF'}
              <input type="file" hidden accept=".pdf,.docx,.doc" onChange={(e) => importFile(e.target.files?.[0])} />
            </label>
            <button className="btn" onClick={() => setEditing({ day: 1, starts: '08:00', ends: '10:00', title: '', venue: '', lecturer: '' })}>
              <Icon name="plus" size={16} /> Add a class
            </button>
          </div>
          {classes.length ? (
            <Saved classes={classes} onEdit={(c) => setEditing(c)} onDelete={async (id) => (await deleteClass(id), load())} />
          ) : (
            <p className="muted small">No timetable yet.</p>
          )}
        </>
      )}

      {editing && (
        <Sheet onClose={() => setEditing(null)} title={editing.id ? 'Edit class' : 'Add a class'}>
            <label className="field">
              Class
              <input value={editing.title ?? ''} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder="e.g. Surgery – Breast disease" />
            </label>
            <div className="grid cols-3">
              {editing.on_date ? (
                <label className="field">
                  Date
                  <input type="date" value={editing.on_date} onChange={(e) => e.target.value && setEditing({ ...editing, on_date: e.target.value, day: new Date(`${e.target.value}T12:00`).getDay() })} />
                </label>
              ) : (
              <label className="field">
                Day
                <select value={editing.day} onChange={(e) => setEditing({ ...editing, day: Number(e.target.value) })}>
                  {DAY_NAMES.map((d, i) => (
                    <option key={d} value={i}>{d}</option>
                  ))}
                </select>
              </label>
              )}
              <label className="field">
                Starts
                <input type="time" value={editing.starts ?? ''} onChange={(e) => setEditing({ ...editing, starts: e.target.value })} />
              </label>
              <label className="field">
                Ends
                <input type="time" value={editing.ends ?? ''} onChange={(e) => setEditing({ ...editing, ends: e.target.value || null })} />
              </label>
            </div>
            <div className="grid cols-2">
              <label className="field">
                Venue
                <input value={editing.venue ?? ''} onChange={(e) => setEditing({ ...editing, venue: e.target.value })} />
              </label>
              <label className="field">
                Lecturer
                <input value={editing.lecturer ?? ''} onChange={(e) => setEditing({ ...editing, lecturer: e.target.value })} />
              </label>
            </div>
            <button
              className="btn primary block"
              disabled={!editing.title?.trim() || !editing.starts}
              onClick={async () => {
                const c = editing as ClassRow;
                await saveClass({ id: c.id && c.id.length > 8 ? c.id : undefined, day: c.day, starts: c.starts, ends: c.ends || null, title: c.title.trim(), venue: c.venue?.trim() || null, lecturer: c.lecturer?.trim() || null, on_date: c.on_date ?? null, course: c.course ?? null });
                setEditing(null);
                load();
              }}
            >
              Save class
            </button>
        </Sheet>
      )}
    </div>
  );
}

const COHORT_KEY = 'tayad-cohort';

/** What an import found, to check before saving. */
function Draft({ found, hasWeek, onSave, onCancel }: { found: Timetable; hasWeek: boolean; onSave: (t: Timetable, replaceWeek: boolean) => Promise<void>; onCancel: () => void }) {
  const [rows, setRows] = useState(() => found.classes.map((c, i) => ({ ...c, id: String(i) })));
  const [saving, setSaving] = useState(false);
  const cohorts = [...new Set(found.classes.flatMap((c) => (c.cohort ? [c.cohort] : [])))].sort();
  const [cohort, setCohort] = useState(() => {
    const last = localStorage.getItem(COHORT_KEY);
    return last && cohorts.includes(last) ? last : cohorts.length === 1 ? cohorts[0] : null;
  });
  const unsure = cohorts.length > 1 && !cohort;
  const mine = rows.filter((c) => !c.cohort || c.cohort === cohort || unsure);
  const dated = found.kind === 'dated';
  const allPast = dated && mine.every((c) => c.on_date! < todayIso());
  const save = async (replaceWeek: boolean) => {
    if (cohort) localStorage.setItem(COHORT_KEY, cohort);
    setSaving(true);
    await onSave({ ...found, classes: mine.map(({ id: _, ...c }) => c) }, replaceWeek);
    setSaving(false);
  };
  const remove = (id: string) => setRows(rows.filter((c) => c.id !== id));
  return (
    <div className="card stack">
      <strong>
        Found {mine.length} {dated ? `${found.course ? `${found.course} ` : ''}lectures` : 'classes'}. Check them, then save.
      </strong>
      {cohorts.length > 1 && (
        <div className="field">
          This timetable covers several classes. Tap yours to continue.
          <div className="chips">
            {cohorts.map((c) => (
              <button key={c} type="button" className={c === cohort ? 'on' : ''} onClick={() => setCohort(c)}>
                {c}
              </button>
            ))}
          </div>
        </div>
      )}
      {allPast && <p className="small" style={{ margin: 0 }}>All of these dates have passed, so they won't show on Home or ring.</p>}
      {found.notes.map((n) => (
        <p key={n} className="small" style={{ margin: 0 }}>{n}</p>
      ))}
      <p className="small muted" style={{ margin: 0 }}>
        {dated ? `Your weekly timetable stays. ${found.course ? `An earlier ${found.course} schedule is replaced.` : ''}` : hasWeek ? 'Add these to the week you have, or replace it. Dated lectures stay either way.' : 'You can edit any class afterwards.'}
      </p>
      {dated ? <LectureList rows={mine} onDelete={remove} /> : <ClassTable rows={mine} onDelete={remove} />}
      <div className="row">
        {!dated && hasWeek && <button className="btn primary" disabled={saving || unsure || !mine.length} onClick={() => save(false)}>Add to my week</button>}
        <button className={`btn ${dated || !hasWeek ? 'primary' : ''}`} disabled={saving || unsure || !mine.length} onClick={() => save(true)}>
          {dated ? 'Save lectures' : hasWeek ? 'Replace my week' : 'Save timetable'}
        </button>
        <button className="btn" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/** The saved week, then lectures still to come, with past ones folded away. */
function Saved({ classes, onEdit, onDelete }: { classes: ClassRow[]; onEdit: (c: ClassRow) => void; onDelete: (id: string) => void }) {
  const lectures = classes.filter((c) => c.on_date);
  const coming = lectures.filter((c) => c.on_date! >= todayIso());
  const past = lectures.filter((c) => c.on_date! < todayIso());
  return (
    <>
      <ClassTable rows={classes.filter((c) => !c.on_date)} onEdit={onEdit} onDelete={onDelete} />
      {coming.length > 0 && (
        <>
          <h2>Coming lectures</h2>
          <LectureList rows={coming} onEdit={onEdit} onDelete={onDelete} />
        </>
      )}
      {past.length > 0 && (
        <details style={{ marginTop: 16 }}>
          <summary>Past lectures ({past.length})</summary>
          <LectureList rows={past} onEdit={onEdit} onDelete={onDelete} />
        </details>
      )}
    </>
  );
}

function LectureList({ rows, onEdit, onDelete }: { rows: ClassRow[]; onEdit?: (c: ClassRow) => void; onDelete: (id: string) => void }) {
  return (
    <ul className="classes">
      {[...rows].sort((a, b) => a.on_date!.localeCompare(b.on_date!) || a.starts.localeCompare(b.starts)).map((c) => (
        <ClassItem key={c.id} c={c} when={new Date(`${c.on_date}T12:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} onEdit={onEdit} onDelete={onDelete} />
      ))}
    </ul>
  );
}

function ClassItem({ c, when, onEdit, onDelete }: { c: ClassRow; when?: string; onEdit?: (c: ClassRow) => void; onDelete: (id: string) => void }) {
  const time = `${c.starts}${c.ends ? `–${c.ends}` : ''}`;
  const facts = [when && time, c.course, c.venue, c.lecturer].filter(Boolean).join(', ');
  return (
    <li>
      <span className="class-time">{when ?? time}</span>
      <span style={{ flex: 1 }}>
        <strong>{c.title}</strong>
        {facts && <span className="file-facts">{facts}</span>}
      </span>
      {onEdit && (
        <button className="icon-btn" aria-label="Edit" onClick={() => onEdit(c)}>
          <Icon name="edit" size={16} />
        </button>
      )}
      <button className="icon-btn" aria-label="Delete" onClick={() => onDelete(c.id)}>
        <Icon name="close" size={16} />
      </button>
    </li>
  );
}

function ClassTable({ rows, onEdit, onDelete }: { rows: ClassRow[]; onEdit?: (c: ClassRow) => void; onDelete: (id: string) => void }) {
  return (
    <div className="stack">
      {DAY_NAMES.map((name, d) => {
        const list = rows.filter((r) => r.day === d).sort((a, b) => a.starts.localeCompare(b.starts));
        if (!list.length) return null;
        return (
          <section key={d}>
            <h3>{name}</h3>
            <ul className="classes">
              {list.map((c) => (
                <ClassItem key={c.id} c={c} onEdit={onEdit} onDelete={onDelete} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

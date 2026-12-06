'use client';

import { useState } from 'react';
import { formatReminderMessage } from '../../lib/ui/ical.mjs';
import { Button } from './ui/button.jsx';

export default function ReminderLink({ path, dueDate }) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);

  async function onDownload(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage('');
    setFailed(false);
    try {
      const response = await fetch(path);
      if (!response.ok) throw new Error('Reminder unavailable');
      const savedMessage = formatReminderMessage(response.headers.get('X-Reminder-Start-Date'), dueDate);
      if (!savedMessage) throw new Error('Reminder date unavailable');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'covered-reminder.ics';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(savedMessage);
    } catch {
      setFailed(true);
      setMessage('Could not save the reminder. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="link-tool">
      <Button asChild variant="outline">
        <a className="btn-secondary" href={path} download="covered-reminder.ics" onClick={onDownload} aria-busy={saving}>
          {saving ? 'Saving reminder…' : 'Add a weekly reminder to my calendar'}
        </a>
      </Button>
      {message ? <p className={failed ? 'base bad status-msg' : 'base'} role="status">{message}</p> : null}
    </div>
  );
}

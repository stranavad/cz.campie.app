import { EMAIL_CLASS, EMAIL_COLOURS, EMAIL_FONT } from '../../../core/emails/email-layout.tsx';

interface ReopenNoteBlockProps {
  readonly note: string;
}

// Optional admin note shown below the Camp's wording when a Health record is reopened for guardians.
export function ReopenNoteBlock({ note }: ReopenNoteBlockProps) {
  return (
    <table
      role="presentation"
      width="100%"
      cellPadding={0}
      cellSpacing={0}
      style={{ borderCollapse: 'collapse', margin: '16px 0' }}
    >
      <tbody>
        <tr>
          <td
            className={EMAIL_CLASS.note}
            style={{
              backgroundColor: EMAIL_COLOURS.noteBackground,
              borderLeft: `3px solid ${EMAIL_COLOURS.noteText}`,
              borderRadius: '8px',
              padding: '12px 16px',
            }}
          >
            <p
              className={EMAIL_CLASS.noteText}
              style={{
                fontFamily: EMAIL_FONT,
                color: EMAIL_COLOURS.noteText,
                fontSize: '12px',
                fontWeight: 600,
                margin: '0 0 6px',
                textTransform: 'uppercase',
              }}
            >
              Poznámka od pořadatele
            </p>
            <p
              className={EMAIL_CLASS.noteText}
              style={{
                fontFamily: EMAIL_FONT,
                color: EMAIL_COLOURS.noteText,
                fontSize: '15px',
                lineHeight: '22px',
                margin: 0,
                whiteSpace: 'pre-wrap',
              }}
            >
              {note}
            </p>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

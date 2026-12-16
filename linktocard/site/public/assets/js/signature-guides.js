// /tools/email-signature-generator: the install steps for each mail app (wording file section 5, reports/
// email-signature-tool/wording.md), shown under the tool for the mail app chosen in the form.
//
// Every guide but Thunderbird's names menus of another company's product that the research holds only as search
// summaries. So a mail app that is not in limits.verifiedGuides (SIGNATURE.verifiedGuides in src/config.ts) gets the
// general steps (W-G0, or W-G0b for an iPhone or iPad), which name no menu; the owner adds a mail app to that list
// once its manual check is done, and its own steps appear. W-G14 is always the last note.
//
// The sentences are those of the wording file, unchanged. A numbered draft ("1. ... 2. ...") is kept as one string
// per step, without its number: the page writes the steps as an ordered list, which numbers them.

const G0 = [
  'Copy the signature with the button above.',
  'In your mail app, open the settings, find "Signature", make a new signature, click into its box and paste.',
  'Save.',
  'Send yourself an email to check it.',
];
const G0_PICTURE = 'If you chose to add the picture in your mail app: in the signature box, delete the words "[Put your picture here]" and, with the cursor in the same place, use the mail app\'s button for inserting a picture to add the small picture you downloaded.';
const G0B = [
  'Set the signature up in a mail app on a computer first, with its picture.',
  'From that mail app, send yourself an email.',
  'On the iPhone or iPad, open the email in Mail, select the whole signature and copy it.',
  'Open the signature setting of Mail on the device and paste.',
];
const G14 = 'We have not been able to test this signature in every mail app. Send yourself an email and look at it on a computer and on a phone before you use it. If the test email shows the words [Put your picture here], the picture step was missed.';

/** Per mail app: its name (W-B73), the steps to paste the signature, to add the picture, the file route, and notes. */
export const GUIDES = Object.freeze({
  any: Object.freeze({ name: 'Any mail app', paste: G0, picture: [G0_PICTURE], source: [], notes: [] }),
  gmail: Object.freeze({
    name: 'Gmail',
    paste: [ // W-G1
      'In Gmail on a computer, click the gear, then "See all settings".',
      'On the "General" tab, scroll to "Signature" and click "Create new". Give it a name.',
      'Click into the box on the right and paste.',
      'Under "Signature defaults", choose it for new emails and, if you want, for replies.',
      'Scroll to the bottom and click "Save Changes".',
    ],
    picture: [ // W-G2
      'In the signature box, delete the words "[Put your picture here]".',
      'Leave the cursor there and click the picture button of the signature box.',
      'Choose "Upload" and pick the small picture you downloaded.',
      'The picture already has the size it should be shown at. If Gmail offers sizes, choose the original size.',
    ],
    source: [],
    notes: ['The Gmail app on a phone has its own "Mobile Signature", which is text only. Leave it empty if you want the app to use the signature you set on the computer.'], // W-G3
  }),
  'outlook-classic': Object.freeze({
    name: 'Outlook for Windows (classic)',
    paste: [ // W-G4
      'Click "File", "Options", "Mail", then "Signatures...".',
      'Click "New" and give it a name.',
      'Click into "Edit signature" and paste.',
      'Under "Choose default signature", pick your account and where to use it.',
      'Click "OK".',
    ],
    picture: [ // W-G5
      'In "Edit signature", delete the words "[Put your picture here]".',
      'Leave the cursor there and click the picture button of the toolbar.',
      'Pick the small picture you downloaded.',
      'If the picture now looks larger than in the preview on this page, drag one of its corners until it is about {w} pixels wide. Outlook can insert pictures larger on Windows screens set to 125% or 150%.',
    ],
    source: ['For people who are at home in Windows folders: Outlook keeps each signature as files in the folder %APPDATA%\\Microsoft\\Signatures. Make a signature in Outlook first and type your name and contact details into it as a placeholder: Outlook keeps a plain-text copy of that. Close Outlook. Open that signature\'s .htm file in Notepad and replace everything between the body tags with what "Copy the HTML" gives you. Add the picture in Outlook afterwards. If your signatures are stored in your mailbox ("roaming signatures"), Outlook may overwrite the file.'], // W-G6
    notes: [],
  }),
  'outlook-new': Object.freeze({
    name: 'New Outlook and Outlook on the web',
    paste: [ // W-G7
      'Click the gear, then "Accounts", then "Signatures".',
      'Make a new signature and give it a name.',
      'Click into the box and paste.',
      'Choose it for new messages and, if you want, for replies.',
      'Click "Save".',
    ],
    picture: [G0_PICTURE],
    source: [],
    notes: [],
  }),
  'outlook-mac': Object.freeze({
    name: 'Outlook for Mac',
    paste: [ // W-G8
      'In the menu bar, click "Outlook", "Settings", then "Signatures".',
      'Click "+".',
      'Paste with Cmd+V and close the window.',
    ],
    picture: [G0_PICTURE],
    source: [],
    notes: [],
  }),
  'apple-mail': Object.freeze({
    name: 'Apple Mail on a Mac',
    paste: [ // W-G9
      'In the menu bar, click "Mail", "Settings", then "Signatures".',
      'Select your account in the left column and click "+".',
      'Paste into the box on the right.',
      'If the fonts change, untick "Always match my default message font".',
    ],
    picture: [ // W-G10
      'In the signature box, delete the words "[Put your picture here]".',
      'Drag the small picture you downloaded from Finder to that place.',
    ],
    source: [],
    notes: [],
  }),
  iphone: Object.freeze({
    name: 'iPhone or iPad Mail',
    paste: [ // W-G11
      'On a computer, send yourself an email with the signature in it.',
      'On the iPhone, open that email in Mail. Press and hold a word of the signature, drag the two handles until the whole signature is selected, and tap Copy.',
      'Open Settings, Apps, Mail, Signature (on older iPhones: Settings, Mail, Signature).',
      'Paste.',
      'If the look is lost, shake the phone and tap "Undo".',
    ],
    picture: [],
    source: [],
    notes: [],
  }),
  thunderbird: Object.freeze({
    name: 'Thunderbird',
    paste: [ // W-G12
      'Open "Account Settings" and select your account.',
      'Tick the box whose label starts with "Use HTML".',
      'Use "Copy the HTML" above and paste it into "Signature text:". Or tick "Attach the signature from a file instead (text, HTML, or image):" and choose the downloaded file.',
    ],
    picture: [],
    source: [],
    notes: ['A picture that is linked from your website stays a link unless you changed Thunderbird\'s settings. A picture inside the signature\'s code is sent by Thunderbird as an attachment in every message.'], // W-G13
  }),
});

const has = (object, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(object, key);
const fill = (text, values) => text.replace(/\{([A-Za-z0-9]+)\}/g, (whole, key) => (values && has(values, key) && values[key] != null ? String(values[key]) : whole));

/**
 * The paste steps with the picture steps right after the step that pastes, so that the picture is added before the
 * signature is saved and before the test email (the steps are numbered); at the end when no step pastes.
 */
function withPicture(paste, picture) {
  let at = -1;
  paste.forEach((step, i) => {
    if (/\bpaste\b/i.test(step)) at = i;
  });
  if (at === -1) return paste.concat(picture);
  return paste.slice(0, at + 1).concat(picture, paste.slice(at + 1));
}

/**
 * The guide for a mail app (an unknown one counts as 'any'): { title, steps, notes }. The general steps unless the
 * mail app is in limits.verifiedGuides; the picture steps only when the picture is added in the mail app
 * (`delivery` 'mailapp'). `values` fills a step's placeholders ({w}: the picture's width in pixels).
 */
export function guideFor(mailApp, delivery, limits, values) {
  const app = has(GUIDES, mailApp) ? mailApp : 'any';
  const guide = GUIDES[app];
  const verified = Boolean(limits && Array.isArray(limits.verifiedGuides) && limits.verifiedGuides.indexOf(app) !== -1);
  let steps;
  let notes;
  if (verified) {
    steps = withPicture(guide.paste, delivery === 'mailapp' ? guide.picture : []);
    notes = guide.source.concat(guide.notes);
  } else if (app === 'iphone') {
    steps = G0B.slice();
    notes = [];
  } else {
    steps = withPicture(G0, delivery === 'mailapp' ? [G0_PICTURE] : []);
    notes = [];
  }
  notes.push(G14);
  return { title: guide.name, steps: steps.map((step) => fill(step, values)), notes: notes.map((note) => fill(note, values)) };
}

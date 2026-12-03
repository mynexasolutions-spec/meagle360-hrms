import { useEffect, useMemo, useRef, useState } from 'react';
import { getMyCompany } from '../../api/company';
import { usePopup } from '../../context/PopupContext';
import logoImg from '../../assets/logo.jpg';
import { useLetterEditor, useUsedFieldKeys } from './LetterEditor';
import { getLetterTheme } from './letterThemes';
import { fieldLabel } from './letterFields';

const loadPrefs = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
};

// Template + colour choice (remembered per studio), the editor, and the
// edited text of each template while HR switches between them.
export function useLetterTemplates(templates, prefsKey) {
  const find = (id) => templates.find((t) => t.id === id) || templates[0];
  const { showConfirm } = usePopup();
  const prefs = useRef(loadPrefs(prefsKey)).current;
  const [templateId, setTemplateId] = useState(find(prefs.templateId).id);
  const [themeId, setThemeId] = useState(getLetterTheme(prefs.themeId).id);
  const defaultTitles = () => Object.fromEntries(templates.map((t) => [t.id, t.title]));
  const [titles, setTitles] = useState(defaultTitles);
  const drafts = useRef({});
  const template = find(templateId);

  const editor = useLetterEditor(template.content);
  const usedKeys = useUsedFieldKeys(editor);

  useEffect(() => {
    localStorage.setItem(prefsKey, JSON.stringify({ templateId, themeId }));
  }, [prefsKey, templateId, themeId]);

  // emitUpdate: true only for changes HR made (so they are auto-saved).
  const setBody = (html, emitUpdate = false) => {
    editor?.chain().setMeta('addToHistory', false).setContent(html, { emitUpdate }).run();
  };

  // Keep the shown template's text in drafts too, so it can still be saved
  // after the editor is torn down (leaving the page).
  const templateIdRef = useRef(templateId);
  templateIdRef.current = templateId;
  useEffect(() => {
    if (!editor) return undefined;
    const keep = () => {
      drafts.current[templateIdRef.current] = editor.getHTML();
    };
    editor.on('update', keep);
    return () => {
      editor.off('update', keep);
    };
  }, [editor]);

  // Edited text and titles of every template, for the auto-saved draft.
  const snapshot = () => ({
    bodies: {
      ...drafts.current,
      ...(editor && !editor.isDestroyed ? { [templateId]: editor.getHTML() } : {}),
    },
    titles,
  });
  // Load a saved draft, or the original templates when there is none.
  const restore = (saved) => {
    drafts.current = { ...(saved?.bodies || {}) };
    setTitles({ ...defaultTitles(), ...(saved?.titles || {}) });
    setBody(drafts.current[templateId] ?? template.content);
  };

  const switchTemplate = (id) => {
    if (id === templateId || !editor) return;
    drafts.current[templateId] = editor.getHTML();
    setTemplateId(id);
    setBody(drafts.current[id] ?? find(id).content);
  };

  const resetBody = async () => {
    const ok = await showConfirm({
      type: 'warning',
      title: 'Reset letter text?',
      message: `The text of the ${template.name} template goes back to the original. Your edits to it will be lost.`,
      confirmText: 'Reset text',
    });
    if (!ok) return;
    delete drafts.current[templateId];
    setBody(template.content, true);
  };

  return {
    template,
    theme: getLetterTheme(themeId),
    themeId,
    setThemeId,
    editor,
    usedKeys,
    switchTemplate,
    resetBody,
    snapshot,
    restore,
    titles,
    title: titles[templateId] ?? '',
    setTitle: (value) => setTitles((prev) => ({ ...prev, [templateId]: value })),
  };
}

const DRAFT_PREFIX = 'letterDraft.';
const DRAFT_MAX_AGE = 60 * 86400000; // drafts untouched for 60 days are dropped

const readDraft = (key) => {
  try {
    return key ? JSON.parse(localStorage.getItem(DRAFT_PREFIX + key)) : null;
  } catch {
    return null;
  }
};

// Drops old drafts so localStorage does not fill up over time.
function pruneDrafts() {
  const now = Date.now();
  for (let i = localStorage.length - 1; i >= 0; i -= 1) {
    const k = localStorage.key(i);
    if (!k?.startsWith(DRAFT_PREFIX)) continue;
    try {
      if (now - (JSON.parse(localStorage.getItem(k))?.savedAt || 0) > DRAFT_MAX_AGE) localStorage.removeItem(k);
    } catch {
      localStorage.removeItem(k);
    }
  }
}

// Auto-saves the letter in this browser (text of each template, titles and
// the form values), one draft per employee / candidate.
//
// Only changes HR makes are saved: call touch() on form edits (text edits in
// the editor are seen by the hook itself). Data filled in from records is not,
// so a letter nobody edited keeps following the employee's record.
//
// load(key) → the saved draft for key (or null), already applied to the editor;
// the caller applies draft.form itself.
export function useLetterDraft(storageKey, studio, form) {
  const { editor } = studio;
  const { showConfirm } = usePopup();
  const dirty = useRef(false);
  const [tick, setTick] = useState(0);
  const [savedAt, setSavedAt] = useState(null);
  const latest = useRef({});
  latest.current = { storageKey, studio, form };

  const touch = () => {
    dirty.current = true;
    setTick((t) => t + 1);
  };

  useEffect(() => {
    if (!editor) return undefined;
    editor.on('update', touch);
    return () => {
      editor.off('update', touch);
    };
  }, [editor]);

  const save = () => {
    const { storageKey: key, studio: s, form: f } = latest.current;
    if (!dirty.current || !key) return;
    const at = Date.now();
    try {
      localStorage.setItem(DRAFT_PREFIX + key, JSON.stringify({ form: f, ...s.snapshot(), savedAt: at }));
      setSavedAt(at);
    } catch {
      // Storage full or blocked: the letter still works, it is just not kept.
    }
  };

  // Save shortly after the last change.
  useEffect(() => {
    if (!dirty.current) return undefined;
    const id = setTimeout(save, 700);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, form, studio.titles]);

  // Do not lose the last keystrokes when leaving the page or closing the tab.
  useEffect(() => {
    window.addEventListener('beforeunload', save);
    pruneDrafts();
    return () => {
      window.removeEventListener('beforeunload', save);
      save();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const savedForm = useRef(null);

  const load = (key) => {
    save(); // keep pending edits of the letter being left
    dirty.current = false;
    const saved = readDraft(key);
    savedForm.current = saved?.form || null;
    studio.restore(saved);
    setSavedAt(saved?.savedAt || null);
    return saved;
  };

  // Asks first (app's own confirm dialog); resolves true when HR agreed.
  const confirmDiscard = () =>
    showConfirm({
      type: 'warning',
      title: 'Discard saved changes?',
      message: 'Your edits to this letter will be removed and it will start again from the template and the latest details.',
      confirmText: 'Discard changes',
    });

  // Forget the draft and go back to the original templates.
  const discard = () => {
    const { storageKey: key } = latest.current;
    if (key) localStorage.removeItem(DRAFT_PREFIX + key);
    dirty.current = false;
    savedForm.current = null;
    setSavedAt(null);
    studio.restore(null);
  };

  // draft.saved('signatoryName'): the value in the loaded draft, if any, so
  // data that arrives later (company details) does not overwrite it.
  const saved = (name) => savedForm.current?.[name];

  return { touch, load, discard, confirmDiscard, saved, savedAt };
}

// Company details for the letterhead and footer, from Settings → Branding
// (edited there, not per letter). onCompany(company) runs once they load.
export function useLetterhead(onCompany) {
  const [company, setCompany] = useState(null);
  const onCompanyRef = useRef(onCompany);
  onCompanyRef.current = onCompany;

  useEffect(() => {
    getMyCompany()
      .then((res) => {
        setCompany(res.data || null);
        if (res.data) onCompanyRef.current?.(res.data);
      })
      .catch(() => {});
  }, []);

  const brand = {
    logo: company?.logo_url || logoImg,
    name: company?.name || '',
    address: company?.company_address || '',
    website: company?.website || '',
    email: company?.email || '',
    phone: company?.phone || '',
    registeredAddress: company?.registered_address || '',
    cin: company?.cin_number || '',
  };

  return { company, brand };
}

// Field popup state: which field was clicked, and where.
export function useFieldPopup() {
  const [popup, setPopup] = useState(null); // { key, rect }
  return {
    popup,
    open: (key, rect) => setPopup({ key, rect }),
    close: () => setPopup(null),
  };
}

// Builds a popup input bound to form[name]. options: [{ value, label }] for selects.
export const bindInput = (form, setField) => (name, label, type = 'text', options) => ({
  label,
  type,
  options,
  value: form[name],
  onChange: (v) => setField(name, v),
});

// e.g. MEA/HR/REL/2026/ME360123
export function autoRefNo(companyName, kind, date, code) {
  const prefix = ((companyName || '').replace(/[^a-z0-9]/gi, '').slice(0, 3) || 'HR').toUpperCase();
  const year = (date || new Date().toISOString()).slice(0, 4);
  return `${prefix}/HR/${kind}/${year}/${code || '0001'}`;
}

// Labels of fields the page shows that have no value yet.
export function useMissingFields(usedKeys, values, alwaysShown = []) {
  return useMemo(() => {
    const shown = new Set([...usedKeys, ...alwaysShown]);
    return [...shown].filter((k) => !values[k]).map(fieldLabel);
    // alwaysShown is a small literal list; its contents are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usedKeys, values, alwaysShown.join(',')]);
}

// Print only #letter-print-page (see the print rules in letters.css).
export function printLetter(fileName, editor) {
  editor?.commands.blur();
  const oldTitle = document.title;
  document.title = fileName.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  document.body.classList.add('printing-letter');
  const restore = () => {
    document.title = oldTitle;
    document.body.classList.remove('printing-letter');
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore);
  setTimeout(() => {
    window.print();
    setTimeout(restore, 1500);
  }, 150);
}

import { supabase } from './supabase';
import { deleteStorageFileByUrl } from './storageUtils';

export interface ApplicantAnswers {
    [key: string]: string;
}

export interface Applicant {
    id: string;
    full_name: string;
    email: string;
    phone_number?: string;
    resume_link?: string;
    fb_link?: string;
    other_socials?: string;
    current_stage: number; // 1: Profile, 2: Q&A, 3: Schedule, 4: Completed
    status: 'incomplete' | 'completed' | 'reviewed' | 'interview_scheduled' | 'hired' | 'rejected';
    answers?: ApplicantAnswers;
    meeting_date?: string;
    meeting_time?: string; // '10:00 AM' | '4:00 PM' | '10:00 PM'
    application_code?: string;
    completed_at?: string;
    owner_notes?: string;
    owner_rating?: number;
    created_at?: string;
    updated_at?: string;
}

export interface SalesQuestion {
    id: string;
    category: 'personality';
    section: 'HR & Personality';
    badge: string;
    question: string;
    hint: string;
    options: [string, string, string, string];
}

export const SALES_QUESTIONS: SalesQuestion[] = [
    // =========================================================================
    // SECTION 1: HR & PERSONALITY ASSESSMENT
    // (Strengths, Weaknesses, Company Value, and Standard HR Interview Questions)
    // =========================================================================
    {
        id: 'q_hr_background',
        category: 'personality',
        section: 'HR & Personality',
        badge: 'About You & Background',
        question: '1. Tell us about yourself, your personal background, and what makes you a great fit for our team.',
        hint: 'Choose the answer that best describes you.',
        options: [
            'I communicate clearly and enjoy helping people.',
            'I am reliable and ready to learn new skills.',
            'I have experience working with customers or clients.',
            'I am motivated to grow and contribute to a team.'
        ]
    },
    {
        id: 'q_hr_strengths_weaknesses',
        category: 'personality',
        section: 'HR & Personality',
        badge: 'Strengths & Weaknesses',
        question: '2. What are your greatest strengths and weaknesses, and what concrete steps do you take to improve your weaknesses?',
        hint: 'Choose the answer closest to how you improve.',
        options: [
            'I ask for feedback and practice the skills I need to improve.',
            'I set small goals and review my progress regularly.',
            'I learn from mistakes and try a better approach next time.',
            'I stay patient and keep working when something is difficult.'
        ]
    },
    {
        id: 'q_hr_motivation_goals',
        category: 'personality',
        section: 'HR & Personality',
        badge: 'Motivation & Why Us',
        question: '3. Why do you want to work with SmartMenu, and what are your career and income goals for the next 12 months?',
        hint: 'Choose the goal that best matches your motivation.',
        options: [
            'I want to build sales skills and grow my career.',
            'I want flexible remote work and performance-based earnings.',
            'I want to help restaurants discover useful digital tools.',
            'I want to learn, improve, and reach clear work goals.'
        ]
    },
    {
        id: 'q_hr_pressure_resilience',
        category: 'personality',
        section: 'HR & Personality',
        badge: 'Handling Pressure & Work Ethic',
        question: '4. How do you handle work pressure, stressful days, and stay self-disciplined in a remote work environment?',
        hint: 'Choose the approach you would most likely use.',
        options: [
            'I organize my tasks and focus on one priority at a time.',
            'I keep a routine and take responsibility for my schedule.',
            'I stay calm, ask for guidance when needed, and keep going.',
            'I check my progress and adjust my plan when needed.'
        ]
    }
];

const LOCAL_STORAGE_KEY = 'webnegosyo_applicants_local';

// Local storage helper fallback
const getLocalApplicants = (): Applicant[] => {
    try {
        const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
};

const saveLocalApplicants = (list: Applicant[]) => {
    try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));
    } catch {
        /* storage full or unavailable */
    }
};

// Valid UUID v4 generator
export const generateUUID = (): string => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
};

// Generate readable code e.g. WN-SC-84921
export const generateApplicationCode = (): string => {
    const randomNum = Math.floor(10000 + Math.random() * 90000);
    return `WN-SC-${randomNum}`;
};

export const APPLICANTS_SQL_SETUP = `-- =========================================================================
-- CREATE APPLICANTS TABLE FOR SALES CONSULTANT HIRING PORTAL
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/tctqctqsuibfrktmirzc/sql/new
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.applicants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    password_hash TEXT,
    phone_number TEXT,
    resume_link TEXT,
    fb_link TEXT,
    other_socials TEXT,
    
    current_stage INT NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'incomplete',
    
    answers JSONB DEFAULT '{}'::jsonb,
    
    meeting_date DATE,
    meeting_time TEXT,
    
    application_code TEXT UNIQUE,
    completed_at TIMESTAMPTZ,
    
    owner_notes TEXT,
    owner_rating INT DEFAULT 0,
    
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_applicants_status ON public.applicants(status);
CREATE INDEX IF NOT EXISTS idx_applicants_email ON public.applicants(email);
CREATE INDEX IF NOT EXISTS idx_applicants_code ON public.applicants(application_code);
CREATE INDEX IF NOT EXISTS idx_applicants_meeting ON public.applicants(meeting_date, meeting_time);

ALTER TABLE public.applicants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can submit and update application" ON public.applicants;
CREATE POLICY "Public can submit and update application" ON public.applicants
    FOR ALL USING (true) WITH CHECK (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'applicants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.applicants;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    NULL;
END $$;`;

/**
 * Check if the applicants table exists in Supabase
 */
export const checkApplicantsTable = async (): Promise<{ exists: boolean; error?: string }> => {
    try {
        const { error } = await supabase
            .from('applicants')
            .select('id')
            .limit(1);

        if (error) {
            if (error.code === 'PGRST205' || error.message?.includes('schema cache')) {
                return { exists: false, error: 'Table public.applicants does not exist in Supabase.' };
            }
            return { exists: false, error: error.message };
        }
        return { exists: true };
    } catch (err: any) {
        return { exists: false, error: err?.message || 'Connection error' };
    }
};

/**
 * Stage 1: Save initial applicant info immediately
 * So owner sees all who started applying even if they drop off later
 */
export const saveStage1Applicant = async (data: {
    id?: string;
    fullName: string;
    email: string;
    phoneNumber: string;
    resumeLink: string;
    fbLink: string;
    otherSocials?: string;
    existingCode?: string;
}): Promise<Applicant> => {
    const id = data.id || generateUUID();
    const code = data.existingCode || generateApplicationCode();
    const now = new Date().toISOString();

    const record: Applicant = {
        id,
        full_name: data.fullName.trim(),
        email: data.email.trim().toLowerCase(),
        phone_number: data.phoneNumber.trim(),
        resume_link: data.resumeLink.trim(),
        fb_link: data.fbLink.trim(),
        other_socials: (data.otherSocials || '').trim(),
        current_stage: 1,
        status: 'incomplete',
        application_code: code,
        answers: {},
        created_at: now,
        updated_at: now
    };

    try {
        const { data: dbData, error } = await supabase
            .from('applicants')
            .upsert([{
                id: record.id,
                full_name: record.full_name,
                email: record.email,
                phone_number: record.phone_number,
                resume_link: record.resume_link,
                fb_link: record.fb_link,
                other_socials: record.other_socials,
                current_stage: record.current_stage,
                status: record.status,
                application_code: record.application_code,
                updated_at: now
            }], { onConflict: 'id' })
            .select('*')
            .single();

        if (error) {
            console.warn('Supabase Stage 1 upsert failed:', error.message);
        } else if (dbData) {
            record.id = dbData.id;
        }
    } catch (err) {
        console.warn('Supabase Stage 1 exception:', err);
    }

    // Sync to local storage
    const local = getLocalApplicants();
    const idx = local.findIndex(a => a.id === record.id || a.email === record.email);
    if (idx >= 0) {
        local[idx] = { ...local[idx], ...record };
    } else {
        local.unshift(record);
    }
    saveLocalApplicants(local);

    return record;
};

/**
 * Stage 2: Save Q&A answers as they progress
 */
export const updateStage2Answers = async (applicantId: string, answers: ApplicantAnswers): Promise<void> => {
    if (!applicantId) return;
    const now = new Date().toISOString();

    try {
        await supabase
            .from('applicants')
            .update({
                answers,
                current_stage: 2,
                updated_at: now
            })
            .eq('id', applicantId);
    } catch (err) {
        console.warn('Supabase Stage 2 update failed:', err);
    }

    const local = getLocalApplicants();
    const idx = local.findIndex(a => a.id === applicantId);
    if (idx >= 0) {
        local[idx].answers = answers;
        local[idx].current_stage = 2;
        local[idx].updated_at = now;
        saveLocalApplicants(local);
    }
};

/**
 * Submit / Finalize a completed application (Stage 3 Complete)
 */
export const submitApplication = async (data: {
    applicantId?: string;
    fullName: string;
    email: string;
    phoneNumber: string;
    resumeLink: string;
    fbLink: string;
    otherSocials?: string;
    answers: ApplicantAnswers;
    meetingDate: string;
    meetingTime: string;
    applicationCode?: string;
}): Promise<Applicant> => {
    const id = data.applicantId || generateUUID();
    const code = data.applicationCode || generateApplicationCode();
    const now = new Date().toISOString();

    const newApplicant: Applicant = {
        id,
        full_name: data.fullName.trim(),
        email: data.email.trim().toLowerCase(),
        phone_number: data.phoneNumber.trim(),
        resume_link: data.resumeLink.trim(),
        fb_link: data.fbLink.trim(),
        other_socials: (data.otherSocials || '').trim(),
        current_stage: 4,
        status: 'completed',
        answers: data.answers,
        meeting_date: data.meetingDate,
        meeting_time: data.meetingTime,
        application_code: code,
        completed_at: now,
        created_at: now,
        updated_at: now
    };

    // Attempt to persist to Supabase
    try {
        const { data: dbData, error } = await supabase
            .from('applicants')
            .upsert([{
                id: newApplicant.id,
                full_name: newApplicant.full_name,
                email: newApplicant.email,
                phone_number: newApplicant.phone_number,
                resume_link: newApplicant.resume_link,
                fb_link: newApplicant.fb_link,
                other_socials: newApplicant.other_socials,
                current_stage: newApplicant.current_stage,
                status: newApplicant.status,
                answers: newApplicant.answers,
                meeting_date: newApplicant.meeting_date,
                meeting_time: newApplicant.meeting_time,
                application_code: newApplicant.application_code,
                completed_at: newApplicant.completed_at,
                updated_at: now
            }], { onConflict: 'id' })
            .select('*')
            .single();

        if (error) {
            console.warn('Supabase upsert failed, saving locally:', error.message);
        } else if (dbData) {
            newApplicant.id = dbData.id;
        }
    } catch (err) {
        console.warn('Network error saving to Supabase, saving locally:', err);
    }

    // Always sync with local storage
    const local = getLocalApplicants();
    const idx = local.findIndex(a => a.id === newApplicant.id || a.email === newApplicant.email);
    if (idx >= 0) {
        local[idx] = { ...local[idx], ...newApplicant };
    } else {
        local.unshift(newApplicant);
    }
    saveLocalApplicants(local);

    return newApplicant;
};

/**
 * Fetch all applicants for Owner Dashboard
 */
export const fetchAllApplicants = async (): Promise<Applicant[]> => {
    const local = getLocalApplicants();

    try {
        const { data, error } = await supabase
            .from('applicants')
            .select('*')
            .order('created_at', { ascending: false });

        if (!error && data) {
            // Merge with local storage in case of offline additions
            const combinedMap = new Map<string, Applicant>();
            data.forEach((item: Applicant) => combinedMap.set(item.id, item));
            local.forEach(item => {
                if (!combinedMap.has(item.id)) combinedMap.set(item.id, item);
            });
            const merged = Array.from(combinedMap.values());
            saveLocalApplicants(merged);
            return merged;
        }
    } catch (err) {
        console.warn('Error fetching applicants from Supabase:', err);
    }

    return local;
};

/**
 * Update applicant status & notes (for Owner)
 */
export const updateApplicantReview = async (
    applicantId: string,
    status: Applicant['status'],
    notes?: string
): Promise<void> => {
    const updates: Partial<Applicant> = {
        status,
        ...(notes !== undefined ? { owner_notes: notes } : {}),
        updated_at: new Date().toISOString()
    };

    try {
        await supabase
            .from('applicants')
            .update(updates)
            .eq('id', applicantId);
    } catch (err) {
        console.warn('Error saving applicant review:', err);
    }

    const local = getLocalApplicants();
    const idx = local.findIndex(a => a.id === applicantId);
    if (idx >= 0) {
        local[idx] = { ...local[idx], ...updates };
        saveLocalApplicants(local);
    }
};

/**
 * Delete an applicant (for Owner)
 */
export const deleteApplicant = async (applicantId: string): Promise<void> => {
    try {
        const { data: existing } = await supabase
            .from('applicants')
            .select('resume_link')
            .eq('id', applicantId)
            .maybeSingle();

        const { error } = await supabase
            .from('applicants')
            .delete()
            .eq('id', applicantId);

        if (error) {
            console.warn('Supabase applicant delete warning:', error.message);
        } else if (existing?.resume_link) {
            void deleteStorageFileByUrl(existing.resume_link);
        }
    } catch (err) {
        console.warn('Network error deleting applicant:', err);
    }

    // Always sync with local storage
    const local = getLocalApplicants();
    const filtered = local.filter(a => a.id !== applicantId);
    saveLocalApplicants(filtered);
};

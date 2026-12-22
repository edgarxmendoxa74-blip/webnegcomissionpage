import React, { useState, useRef, useEffect } from 'react';
import {
    SALES_QUESTIONS,
    type Applicant,
    submitApplication,
    saveStage1Applicant,
    updateStage2Answers
} from '../lib/applicants';
import { compressImageFile, deleteStorageFileByUrl } from '../lib/storageUtils';
import { uploadImage } from '../lib/cloudinary';
import {
    User,
    Mail,
    Phone,
    Facebook,
    Share2,
    CheckCircle2,
    ArrowRight,
    Send,
    AlertCircle,
    UploadCloud,
    Image as ImageIcon,
    Trash2,
    ChevronLeft,
    ChevronRight,
    ChevronDown,
    UserCheck,
    X,
    Video,
    PlayCircle,
    Award,
    CheckCheck,
    ExternalLink
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    type TrainingVideo,
    DEFAULT_TRAINING_VIDEOS,
    fetchTrainingVideos,
    getWatchedVideoIds,
    markVideoWatched
} from '../lib/trainingVideos';

const TARGET_EMAIL = 'webnegosyo3@gmail.com';

export const ApplicantPortal: React.FC = () => {
    // false = Home view (Poster & Apply button), true = Fill-up forms
    const [showApplicationForm, setShowApplicationForm] = useState(false);
    const [showJobDetails, setShowJobDetails] = useState(false);
    const [showOptionalProfile, setShowOptionalProfile] = useState(false);

    // Form Stage: 1 = Profile, 2 = Q&A, 3 = Meeting
    const [currentStep, setCurrentStep] = useState(1);

    // Stage 1: Profile Info
    const [fullName, setFullName] = useState('');
    const [email, setEmail] = useState('');
    const [phoneNumber, setPhoneNumber] = useState('');
    const [resumeLink, setResumeLink] = useState('');
    const [resumeFileName, setResumeFileName] = useState('');
    const [resumeFileSize, setResumeFileSize] = useState('');
    const [useManualLink, setUseManualLink] = useState(false);
    const [uploadingImage, setUploadingImage] = useState(false);
    const [fbLink, setFbLink] = useState('');
    const [otherSocials, setOtherSocials] = useState('');

    const fileInputRef = useRef<HTMLInputElement>(null);

    // Stage 2: Q&A Answers
    const [answers, setAnswers] = useState<{ [key: string]: string }>({});

    // UI State
    const [loading, setLoading] = useState(false);
    const [savingStage, setSavingStage] = useState(false);
    const [applicantId, setApplicantId] = useState<string>('');
    const [appCode, setAppCode] = useState<string>('');
    const [error, setError] = useState<string | null>(null);
    const [showCompletionModal, setShowCompletionModal] = useState(false);
    const [completedApplicant, setCompletedApplicant] = useState<Applicant | null>(null);
    const [copiedCode, setCopiedCode] = useState(false);
    const [copiedEmail, setCopiedEmail] = useState(false);

    // Step 3 Training Videos State
    const [showTrainingModal, setShowTrainingModal] = useState(false);
    const [trainingVideos, setTrainingVideos] = useState<TrainingVideo[]>(DEFAULT_TRAINING_VIDEOS);
    const [activeTrainingTab, setActiveTrainingTab] = useState<1 | 2 | 3>(1);
    const [watchedVideoIds, setWatchedVideoIds] = useState<number[]>([]);
    const [showTrainingCompleteModal, setShowTrainingCompleteModal] = useState(false);
    const [applicantTrainingName, setApplicantTrainingName] = useState('');
    const [applicantTrainingFb, setApplicantTrainingFb] = useState('');


    const handleCloseCompletionModal = () => {
        setShowCompletionModal(false);
        setShowApplicationForm(false);
        setCurrentStep(1);
        setCompletedApplicant(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    // Load Training Videos and Watched State
    useEffect(() => {
        const loadVideos = async () => {
            try {
                const list = await fetchTrainingVideos();
                setTrainingVideos(list);
            } catch {
                // ignore
            }
        };
        loadVideos();
        setWatchedVideoIds(getWatchedVideoIds());

        const handleVideosChanged = (e: any) => {
            if (e.detail) setTrainingVideos(e.detail);
        };
        const handleWatchedChanged = (e: any) => {
            if (e.detail) setWatchedVideoIds(e.detail);
        };
        window.addEventListener('smartmenu_training_videos_changed', handleVideosChanged);
        window.addEventListener('smartmenu_watched_videos_changed', handleWatchedChanged);

        return () => {
            window.removeEventListener('smartmenu_training_videos_changed', handleVideosChanged);
            window.removeEventListener('smartmenu_watched_videos_changed', handleWatchedChanged);
        };
    }, []);

    // Sync applicant name and FB account for training email
    useEffect(() => {
        if (fullName.trim() && !applicantTrainingName) {
            setApplicantTrainingName(fullName.trim());
        }
    }, [fullName, applicantTrainingName]);

    useEffect(() => {
        if (fbLink.trim() && !applicantTrainingFb) {
            setApplicantTrainingFb(fbLink.trim());
        }
    }, [fbLink, applicantTrainingFb]);

    // Handle Marking a Training Video as Watched
    const handleMarkWatched = (videoId: number) => {
        const updated = markVideoWatched(videoId);
        setWatchedVideoIds(updated);
        if (updated.length === 3) {
            setShowTrainingCompleteModal(true);
        }
    };

    // Helper: is this a YouTube URL for embed
    const getYouTubeEmbedUrl = (url?: string) => {
        if (!url) return null;
        try {
            if (url.includes('youtube.com/watch')) {
                const urlObj = new URL(url);
                const videoId = urlObj.searchParams.get('v');
                return videoId ? `https://www.youtube.com/embed/${videoId}` : null;
            }
            if (url.includes('youtu.be/')) {
                const parts = url.split('youtu.be/');
                const videoId = parts[1]?.split('?')[0];
                return videoId ? `https://www.youtube.com/embed/${videoId}` : null;
            }
        } catch {
            return null;
        }
        return null;
    };

    const getDriveEmbedUrl = (url?: string) => {
        if (!url) return null;
        try {
            const match = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
            if (match && match[1]) {
                return `https://drive.google.com/file/d/${match[1]}/preview`;
            }
        } catch {
            return null;
        }
        return null;
    };

    // Training Completion Email URLs
    const getTrainingCompletionEmailUrls = () => {
        const name = (applicantTrainingName || fullName || 'SmartMenu Sales Applicant').trim();
        const subject = `SmartMenu Training Completed - ${name}`;
        const body =
            `Hi SmartMenu Team,\n\n` +
            `I completed all three Sales Consultant training modules.\n\n` +
            `Applicant details:\n` +
            `Name: ${name}\n` +
            `Email: ${email.trim() || 'N/A'}\n` +
            `Phone: ${phoneNumber.trim() || 'N/A'}\n` +
            `Application code: ${completedApplicant?.application_code || appCode || 'N/A'}\n\n` +
            `Completed modules:\n` +
            `1. ${trainingVideos.find(v => v.id === 1)?.title || 'Training 1'}\n` +
            `2. ${trainingVideos.find(v => v.id === 2)?.title || 'Training 2'}\n` +
            `3. ${trainingVideos.find(v => v.id === 3)?.title || 'Training 3'}\n\n` +
            `Please let me know the next steps.\n\n${name}`;

        const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${TARGET_EMAIL}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        const mailtoUrl = `mailto:${TARGET_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

        return { gmailUrl, mailtoUrl, subject, body };
    };

    const personalityQuestions = SALES_QUESTIONS.filter(q => q.category === 'personality');
    const answeredCount = Object.keys(answers).filter(k => answers[k]?.trim()).length;
    const personalityAnswered = personalityQuestions.filter(q => answers[q.id]?.trim()).length;

    // Helper: compress image file via canvas (<300KB)
    const compressImage = (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = (event) => {
                const img = new Image();
                img.src = event.target?.result as string;
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    let width = img.width;
                    let height = img.height;
                    const maxDim = 1600;

                    if (width > maxDim || height > maxDim) {
                        if (width > height) {
                            height = Math.round((height * maxDim) / width);
                            width = maxDim;
                        } else {
                            width = Math.round((width * maxDim) / height);
                            height = maxDim;
                        }
                    }

                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    if (ctx) {
                        ctx.drawImage(img, 0, 0, width, height);
                        resolve(canvas.toDataURL('image/jpeg', 0.82));
                    } else {
                        resolve(img.src);
                    }
                };
                img.onerror = (err) => reject(err);
            };
            reader.onerror = (err) => reject(err);
        });
    };

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            setError('Please select an image file (JPG, PNG, WebP).');
            return;
        }

        try {
            setError(null);
            setUploadingImage(true);

            // Compress image before uploading to save bandwidth
            const compressedFile = await compressImageFile(file);

            let storedUrl = '';
            try {
                const uploaded = await uploadImage(compressedFile, 'webnegosyo/applicants');
                storedUrl = uploaded.url;
            } catch (err: any) {
                console.warn('Cloudinary upload failed, falling back to base64:', err?.message);
            }

            if (storedUrl) {
                if (resumeLink && resumeLink !== storedUrl) {
                    void deleteStorageFileByUrl(resumeLink);
                }
                setResumeLink(storedUrl);
            } else {
                const compressed = await compressImage(file);
                setResumeLink(compressed);
            }

            setResumeFileName(compressedFile.name);
            setResumeFileSize(`${(compressedFile.size / 1024).toFixed(0)} KB`);
        } catch {
            setError('Failed to process image. Please try another photo.');
        } finally {
            setUploadingImage(false);
        }
    };

    const handleRemoveImage = () => {
        setResumeLink('');
        setResumeFileName('');
        setResumeFileSize('');
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    // Stage 1 → Stage 2 (AUTOMATICALLY SAVES APPLICANT TO DATABASE!)
    const handleProceedToQA = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (!fullName.trim() || !email.trim() || !phoneNumber.trim() || !fbLink.trim()) {
            setError('Please fill in your name, email, phone number, and Facebook profile link or account name.');
            return;
        }
        setSavingStage(true);
        try {
            const saved = await saveStage1Applicant({
                id: applicantId || undefined,
                fullName,
                email,
                phoneNumber,
                resumeLink,
                fbLink,
                otherSocials,
                existingCode: appCode || undefined
            });
            if (saved?.id) setApplicantId(saved.id);
            if (saved?.application_code) setAppCode(saved.application_code);
        } catch (err) {
            console.warn('Silent fallback for stage 1:', err);
        } finally {
            setSavingStage(false);
        }

        setCurrentStep(2);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    // Stage 2 → Stage 3 (ALL QUESTIONS STRICTLY REQUIRED!)
    const handleProceedToMeeting = async () => {
        setError(null);
        const missing = SALES_QUESTIONS.filter(q => !answers[q.id]?.trim());
        if (missing.length > 0) {
            const firstMissingIdx = SALES_QUESTIONS.findIndex(q => q.id === missing[0].id) + 1;
            setError(`All ${SALES_QUESTIONS.length} questions are required. Please answer Question #${firstMissingIdx} before proceeding (${SALES_QUESTIONS.length - missing.length}/${SALES_QUESTIONS.length} answered).`);
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }

        if (applicantId) {
            try {
                await updateStage2Answers(applicantId, answers);
            } catch (err) {
                console.warn('Silent fallback for stage 2 answers:', err);
            }
        }

        setCurrentStep(3);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleCompleteTrainingApplication = async () => {
        if (watchedVideoIds.length < 3) {
            setError(`Pakipanuod po muna ang lahat ng 3 training videos bago mag-send ng application (${watchedVideoIds.length}/3 complete).`);
            return;
        }
        setError(null);
        setLoading(true);
        try {
            const result = await submitApplication({
                applicantId: applicantId || undefined,
                applicationCode: appCode || undefined,
                fullName: fullName || applicantTrainingName,
                email,
                phoneNumber,
                resumeLink,
                fbLink,
                otherSocials,
                answers,
                meetingDate: new Date().toISOString().split('T')[0],
                meetingTime: '10:00 AM'
            });
            setCompletedApplicant(result);
            setShowTrainingCompleteModal(true);
        } catch (err: any) {
            console.warn('Fallback submit application:', err);
            setShowTrainingCompleteModal(true);
        } finally {
            setLoading(false);
        }
    };

    const handleSendTrainingMessage = async () => {
        if (!completedApplicant) {
            try {
                const res = await submitApplication({
                    applicantId,
                    applicationCode: appCode || undefined,
                    fullName: fullName || applicantTrainingName,
                    email,
                    phoneNumber,
                    resumeLink,
                    fbLink,
                    otherSocials,
                    answers,
                    meetingDate: new Date().toISOString().split('T')[0],
                    meetingTime: '10:00 AM'
                });
                setCompletedApplicant(res);
            } catch (e) {
                console.warn('Silent save on training send:', e);
            }
        }
    };

    // Generate Gmail URLs
    const getEmailUrls = (app: Applicant) => {
        const subject = `SmartMenu Sales Consultant Application Code: ${app.application_code} - ${app.full_name}`;
        const body =
            `Hi WebNegosyo / SmartMenu Team,\n\n` +
            `I have officially submitted my application for the Sales Consultant position.\n\n` +
            `📋 APPLICANT DETAILS:\n` +
            `• Full Name: ${app.full_name}\n` +
            `• Application Code: ${app.application_code}\n` +
            `• Phone Number: ${app.phone_number}\n` +
            `• Email: ${app.email}\n` +
            `• Facebook Profile: ${app.fb_link || 'N/A'}\n` +
            `• Other Socials / Online: ${app.other_socials || 'N/A'}\n\n` +
            `📅 SCHEDULED INTERVIEW:\n` +
            `• Date: ${app.meeting_date}\n` +
            `• Time Slot: ${app.meeting_time}\n\n` +
            (app.resume_link && !app.resume_link.startsWith('data:') ? `📎 Resume Link: ${app.resume_link}\n\n` : '') +
            `Please confirm my interview schedule. Thank you!\n\n` +
            `Respectfully,\n` +
            `${app.full_name}`;

        const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${TARGET_EMAIL}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        const mailtoUrl = `mailto:${TARGET_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

        return { gmailUrl, mailtoUrl };
    };


    const handleCopyCode = () => {
        if (!completedApplicant?.application_code) return;
        navigator.clipboard.writeText(completedApplicant.application_code);
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
    };

    const handleCopyEmail = () => {
        navigator.clipboard.writeText(TARGET_EMAIL);
        setCopiedEmail(true);
        setTimeout(() => setCopiedEmail(false), 2000);
    };

    return (
        <div className="min-h-screen overflow-x-hidden bg-zinc-50 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-white">
            <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/90 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
                <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
                    <div className="flex items-center gap-2.5">
                        <img src="/smartmenu-logo.jpg" alt="SmartMenu" className="h-9 w-auto object-contain" draggable={false} />
                        <p className="border-l border-zinc-200 pl-2.5 text-[9px] font-black uppercase tracking-widest text-[#F5A623]">Careers</p>
                    </div>
                    {showApplicationForm ? (
                        <button
                            type="button"
                            onClick={() => {
                                setShowApplicationForm(false);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-600 bg-zinc-800 px-3 py-2 text-xs font-bold text-white transition hover:border-red-400 hover:bg-zinc-700"
                        >
                            <ChevronLeft className="h-4 w-4" /> Back
                        </button>
                    ) : (
                        <p className="hidden text-[11px] font-bold uppercase tracking-widest text-zinc-400 sm:block">Grow with SmartMenu</p>
                    )}
                </div>
            </header>

            {/* Main Content Area */}
            <main className="w-full">
                {!showApplicationForm ? (
                    <section className="bg-white animate-in fade-in duration-300 dark:bg-zinc-900">
                        <div className="relative overflow-hidden bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-900 px-4 py-20 text-center sm:px-12 sm:py-28 dark:from-zinc-950 dark:via-zinc-900 dark:to-zinc-950">
                            <div className="pointer-events-none absolute -top-24 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-[#F5A623]/10 blur-3xl" />
                            <div className="relative mx-auto max-w-4xl">
                            <div className="mb-6 flex justify-center">
                                <div className="inline-block rounded-2xl bg-white p-3 shadow-2xl shadow-black/40">
                                    <img src="/smartmenu-logo.jpg" alt="SmartMenu" className="h-auto w-36 select-none object-contain sm:w-44" draggable={false} />
                                </div>
                            </div>
                            <div className="mb-2"><span className="text-5xl font-black tracking-tight text-white sm:text-6xl">Smart</span><span className="text-5xl font-black tracking-tight text-[#E8191A] sm:text-6xl">Menu</span></div>
                            <p className="mb-8 text-xs font-bold uppercase tracking-[0.25em] text-[#F5A623] sm:text-sm">Careers · Growing Restaurants. Together.</p>
                            <h1 className="mt-5 text-3xl font-black leading-tight tracking-tight text-white sm:text-5xl">
                                Build your career as a<br className="hidden sm:block" /> Sales Consultant
                            </h1>
                            <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">
                                Help restaurants discover SmartMenu and grow your sales career with training and support from our team.
                            </p>
                            <button
                                type="button"
                                onClick={() => {
                                    setShowApplicationForm(true);
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                                className="mt-7 inline-flex w-full max-w-xs items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-4 text-sm font-black uppercase tracking-wider text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700 active:scale-[0.98]"
                            >
                                Apply Now <ArrowRight className="h-5 w-5" />
                            </button>
                            </div>
                        </div>

                        <div className="mx-auto my-12 max-w-4xl overflow-hidden rounded-2xl border border-zinc-200 bg-white text-left shadow-sm dark:border-zinc-700 dark:bg-zinc-800">
                            <button
                                type="button"
                                onClick={() => setShowJobDetails((open) => !open)}
                                aria-expanded={showJobDetails}
                                className="flex w-full items-center justify-between gap-4 p-5 text-left transition hover:bg-zinc-50 dark:hover:bg-zinc-700 sm:p-6"
                            >
                                <span>
                                    <span className="block text-lg font-black text-zinc-950 dark:text-white">See Sales Consultant Details</span>
                                    <span className="mt-1 block text-sm text-zinc-600 dark:text-zinc-300">Role, skills, training, and work setup</span>
                                </span>
                                <ChevronDown className={`h-5 w-5 shrink-0 text-zinc-600 transition-transform dark:text-zinc-300 ${showJobDetails ? 'rotate-180' : ''}`} />
                            </button>
                            {showJobDetails && (
                                <div className="space-y-5 border-t border-zinc-100 p-5 dark:border-zinc-700 sm:p-6">
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <div className="rounded-xl bg-emerald-50 p-4">
                                            <p className="text-xs font-black uppercase tracking-wider text-emerald-800">Commission-based</p>
                                            <p className="mt-1 text-sm leading-relaxed text-zinc-700">Earn commission from successful sales. This role is commission-based.</p>
                                        </div>
                                        <div className="rounded-xl bg-sky-50 p-4">
                                            <p className="text-xs font-black uppercase tracking-wider text-sky-800">Work from home</p>
                                            <p className="mt-1 text-sm leading-relaxed text-zinc-700">Work remotely and connect with prospective restaurant clients online and by phone.</p>
                                        </div>
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-black text-zinc-900 dark:text-white">Helpful skills</h3>
                                        <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
                                            <li>Good communication and a friendly, professional approach</li>
                                            <li>Comfortable talking to clients and explaining a product</li>
                                            <li>Reliable, self-motivated, and able to work independently</li>
                                            <li>Basic use of a smartphone or computer and a stable internet connection</li>
                                            <li>Willingness to learn; experience is not required</li>
                                        </ul>
                                    </div>
                                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                                        <h3 className="text-sm font-black text-amber-950">Training is provided</h3>
                                        <p className="mt-1 text-sm leading-relaxed text-amber-900">We provide product orientation, sales training, and guidance to help you learn the process.</p>
                                    </div>
                                </div>
                            )}
                        </div>
                        <div className="mx-auto -mt-8 mb-12 flex max-w-4xl justify-center px-4">
                            <a
                                href="https://www.facebook.com/WebNegosyoOfficial"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex w-full max-w-sm items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-5 py-3.5 text-sm font-black text-zinc-900 shadow-sm transition hover:bg-zinc-50 active:scale-[0.98]"
                            >
                                <Facebook className="h-4 w-4 text-[#1877F2]" />
                                Visit our SmartMenu FB Page
                                <ExternalLink className="h-3.5 w-3.5 text-zinc-500" />
                            </a>
                        </div>
                    </section>
                ) : (
                    /* VIEW 2: COMPACT 3-STEP FILL-UP FORM                           */
                    /* ============================================================== */
                    <div className="mx-auto w-full max-w-3xl space-y-3 px-4 py-8 animate-in fade-in duration-200">
                        {/* Compact Top Bar */}
                        <div className="rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-3 shadow-lg shadow-black/20">
                            <div className="mb-2 flex items-center justify-between gap-3">
                                <span className="text-xs font-black uppercase tracking-wider text-white">Section {currentStep} of 3</span>
                                <span className="text-[10px] font-bold text-zinc-400">{currentStep === 1 ? 'Profile' : currentStep === 2 ? 'Questions' : 'Training'}</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
                                <div className="h-full rounded-full bg-gradient-to-r from-[#E8191A] to-[#F5A623] transition-all duration-300" style={{ width: `${(currentStep / 3) * 100}%` }} />
                            </div>
                        </div>

                        {/* Error Notice */}
                        {error && (
                            <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2 text-xs font-bold animate-in fade-in">
                                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                                <span className="leading-tight">{error}</span>
                            </div>
                        )}

                        {/* ===== STAGE 1: PROFILE ===== */}
                        {currentStep === 1 && (
                            <div className="rounded-3xl border border-zinc-700 bg-zinc-900 p-5 text-white shadow-xl shadow-black/30 sm:p-8">
                                <form onSubmit={handleProceedToQA} className="space-y-5">
                                    <div className="mb-2 border-b border-zinc-700 pb-4">
                                        <h2 className="mt-1 text-xl font-black tracking-tight text-white">Your contact details</h2>
                                        <p className="mt-1 text-sm text-zinc-300"><span className="font-semibold text-white">Name, email, phone, and Facebook profile</span> are required. Resume and other social links are optional.</p>
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-black uppercase tracking-wider text-zinc-200">
                                            Full Name *
                                        </label>
                                        <div className="relative">
                                            <input
                                                type="text"
                                                required
                                                placeholder="e.g. Juan Dela Cruz"
                                                value={fullName}
                                                onChange={(e) => setFullName(e.target.value)}
                                                className="w-full pl-10 pr-3 py-3.5 bg-zinc-800 border border-zinc-700 rounded-xl font-semibold text-base text-white placeholder:text-zinc-500 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
                                            />
                                            <User className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        <div className="space-y-1">
                                            <label className="text-[11px] font-black uppercase tracking-wider text-zinc-200">
                                                Email *
                                            </label>
                                            <div className="relative">
                                                <input
                                                    type="email"
                                                    required
                                                    placeholder="juan@gmail.com"
                                                    value={email}
                                                    onChange={(e) => setEmail(e.target.value)}
                                                    className="w-full pl-10 pr-3 py-3.5 bg-zinc-800 border border-zinc-700 rounded-xl font-semibold text-base text-white placeholder:text-zinc-500 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
                                                />
                                                <Mail className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                            </div>
                                        </div>

                                        <div className="space-y-1">
                                            <label className="text-[11px] font-black uppercase tracking-wider text-zinc-200">
                                                Phone *
                                            </label>
                                            <div className="relative">
                                                <input
                                                    type="tel"
                                                    required
                                                    placeholder="0912 345 6789"
                                                    value={phoneNumber}
                                                    onChange={(e) => setPhoneNumber(e.target.value)}
                                                    className="w-full pl-10 pr-3 py-3.5 bg-zinc-800 border border-zinc-700 rounded-xl font-semibold text-base text-white placeholder:text-zinc-500 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
                                                />
                                                <Phone className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="space-y-1">
                                        <label className="text-[11px] font-black uppercase tracking-wider text-zinc-200">Facebook Profile Link or Account Name *</label>
                                        <div className="relative">
                                            <input type="text" required placeholder="facebook.com/juan or Juan Dela Cruz" value={fbLink} onChange={(e) => setFbLink(e.target.value)} className="w-full pl-10 pr-3 py-3.5 bg-zinc-800 border border-zinc-700 rounded-xl font-semibold text-base text-white placeholder:text-zinc-500 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20" />
                                            <Facebook className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                        </div>
                                        <p className="text-[10px] text-zinc-400 font-medium">Ilagay ang profile link o eksaktong Facebook account name.</p>
                                    </div>

                                    <details open={showOptionalProfile} onToggle={(event) => setShowOptionalProfile(event.currentTarget.open)} className="group rounded-2xl border border-zinc-700 bg-zinc-800">
                                        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 text-sm font-bold text-white marker:content-none">
                                            <span>Optional details <span className="font-normal text-zinc-300">— Resume and social links</span></span>
                                            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-300 transition-transform group-open:rotate-180" />
                                        </summary>
                                        <div className="space-y-5 border-t border-zinc-700 p-4">
                                    {/* Compact Resume Image Upload */}
                                    <div className="space-y-1">
                                        <div className="flex items-center justify-between">
                                            <label className="text-[11px] font-black uppercase tracking-wider text-zinc-200 flex items-center gap-1">
                                                <ImageIcon className="w-3 h-3 text-red-600" />
                                                <span>Resume Photo (optional)</span>
                                            </label>
                                            <button
                                                type="button"
                                                onClick={() => setUseManualLink(!useManualLink)}
                                                className="text-[8px] font-bold text-orange-600 underline"
                                            >
                                                {useManualLink ? 'Upload photo' : 'Or enter link'}
                                            </button>
                                        </div>

                                        {!useManualLink ? (
                                            <div>
                                                <input
                                                    type="file"
                                                    ref={fileInputRef}
                                                    accept="image/*"
                                                    onChange={handleImageUpload}
                                                    className="hidden"
                                                />

                                                {resumeLink && resumeLink.startsWith('data:image/') ? (
                                                    <div className="p-2 bg-zinc-800 border border-zinc-700 rounded-xl flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <img
                                                                src={resumeLink}
                                                                alt="Resume"
                                                                className="w-10 h-10 rounded-lg object-cover bg-white border border-amber-200 shrink-0"
                                                            />
                                                            <div className="min-w-0">
                                                                <p className="font-black text-xs text-white truncate">
                                                                    {resumeFileName || 'resume.jpg'}
                                                                </p>
                                                                <span className="text-[10px] text-zinc-300 font-bold">{resumeFileSize || 'Ready'}</span>
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center gap-1 shrink-0">
                                                            <button
                                                                type="button"
                                                                onClick={() => fileInputRef.current?.click()}
                                                                className="px-2 py-1 bg-zinc-700 text-white border border-zinc-600 rounded text-[10px] font-bold"
                                                            >
                                                                Change
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={handleRemoveImage}
                                                                className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                                                            >
                                                                <Trash2 className="w-3.5 h-3.5" />
                                                            </button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div
                                                        onClick={() => fileInputRef.current?.click()}
                                                        className="border-2 border-dashed border-zinc-600 hover:border-red-400 bg-zinc-800 rounded-xl p-4 text-center cursor-pointer"
                                                    >
                                                        {uploadingImage ? (
                                                            <span className="text-sm font-bold text-zinc-200">Processing photo...</span>
                                                        ) : (
                                                            <div className="flex items-center justify-center gap-2 text-zinc-100">
                                                                <UploadCloud className="w-4 h-4 text-red-600" />
                                                                <span className="font-bold text-sm">Tap to upload Resume photo (JPG/PNG)</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        ) : (
                                            <input
                                                type="url"
                                                placeholder="https://drive.google.com/..."
                                                value={resumeLink}
                                                onChange={(e) => setResumeLink(e.target.value)}
                                                className="w-full px-3 py-3.5 bg-zinc-800 border border-zinc-700 rounded-xl font-semibold text-base text-white placeholder:text-zinc-500 outline-none focus:border-red-500"
                                            />
                                        )}
                                    </div>

                                    <div className="space-y-1">
                                        <label className="text-[11px] font-black uppercase tracking-wider text-zinc-200 flex items-center gap-1">
                                            Other Socials / Online Link
                                            <span className="text-zinc-400 font-bold normal-case tracking-normal">(optional)</span>
                                        </label>
                                        <div className="relative">
                                            <input
                                                type="text"
                                                placeholder="e.g. TikTok, LinkedIn, Instagram (optional)"
                                                value={otherSocials}
                                                onChange={(e) => setOtherSocials(e.target.value)}
                                                className="w-full pl-10 pr-3 py-3.5 bg-zinc-800 border border-zinc-700 rounded-xl font-semibold text-base text-white placeholder:text-zinc-500 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
                                            />
                                            <Share2 className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                        </div>
                                    </div>
                                        </div>
                                    </details>

                                    <button
                                        type="submit"
                                        disabled={savingStage}
                                        className="w-full mt-2 py-3 bg-gradient-to-r from-red-600 to-amber-500 hover:from-red-700 hover:to-amber-600 text-white rounded-xl font-black text-xs uppercase tracking-widest shadow-md transition-all active:scale-98 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                                    >
                                        <span>{savingStage ? 'Saving...' : 'Move to Section 2'}</span>
                                        <ArrowRight className="w-4 h-4" />
                                    </button>
                                </form>
                            </div>
                        )}

                        {/* ===== STAGE 2: Q&A ASSESSMENT (HR & PERSONALITY) ===== */}
                        {currentStep === 2 && (
                            <div className="space-y-6 rounded-3xl border border-zinc-700 bg-zinc-900 p-5 text-white shadow-xl shadow-black/30 sm:p-8">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-zinc-700">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h3 className="text-sm font-black uppercase tracking-wider text-white">
                                                Candidate Assessment
                                            </h3>
                                            <span className="px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-wider bg-red-100 text-red-800 border border-red-200">
                                                All Questions Required *
                                            </span>
                                        </div>
                                        <p className="mt-1 text-xs font-medium text-zinc-300">
                                            HR & Personality • {SALES_QUESTIONS.length} Questions (Kailangang masagutan lahat)
                                        </p>
                                    </div>
                                    <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full border self-start sm:self-auto ${
                                        answeredCount === SALES_QUESTIONS.length
                                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                            : 'bg-amber-50 text-amber-900 border-amber-200'
                                    }`}>
                                        {answeredCount}/{SALES_QUESTIONS.length} Answered
                                    </span>
                                </div>

                                {/* SECTION 1: HR & PERSONALITY ASSESSMENT */}
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-[#E8191A] to-[#c0121a] p-4 text-white shadow-md shadow-red-900/10">
                                        <div className="flex items-center gap-2">
                                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 text-white shadow-sm">
                                                <UserCheck className="w-3.5 h-3.5" />
                                            </div>
                                            <div>
                                                <h4 className="text-xs font-black uppercase leading-tight text-white">
                                                    Section 2: HR & Personality Interview *
                                                </h4>
                                                <p className="mt-1 text-[10px] font-medium text-red-100">
                                                    Strengths, weaknesses & company value
                                                </p>
                                            </div>
                                        </div>
                                        <span className={`text-[9px] font-black px-2 py-0.5 rounded-full border shrink-0 ${
                                            personalityAnswered === personalityQuestions.length
                                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                                    : 'bg-white/90 text-zinc-700 border-white/50'
                                        }`}>
                                            {personalityAnswered}/{personalityQuestions.length}
                                        </span>
                                    </div>

                                    <div className="space-y-4">
                                        {personalityQuestions.map((q, idx) => {
                                            const isAnswered = !!answers[q.id]?.trim();
                                            return (
                                                <div
                                                    key={q.id}
                                                    className={`space-y-3 rounded-2xl border p-4 transition-all ${
                                                        isAnswered
                                                            ? 'bg-emerald-950/30 border-emerald-800'
                                                            : 'bg-zinc-800 border-zinc-700'
                                                    }`}
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                                                            {q.badge}
                                                        </span>
                                                        <div className="flex items-center gap-1.5">
                                                            <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-full ${
                                                                isAnswered
                                                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                                                    : 'bg-rose-100 text-rose-700 border border-rose-200'
                                                            }`}>
                                                                {isAnswered ? 'Answered ✓' : 'Required *'}
                                                            </span>
                                                            <span className="text-[9px] font-bold text-zinc-400">
                                                                #{idx + 1}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <p className="font-extrabold text-sm text-white leading-relaxed">
                                                        {q.question} <span className="text-red-500">*</span>
                                                    </p>

                                                    <div className="grid gap-2 sm:grid-cols-2">
                                                        {q.options.map((option, optionIndex) => {
                                                            const letter = String.fromCharCode(65 + optionIndex);
                                                            const answerValue = `${letter}. ${option}`;
                                                            const selected = answers[q.id] === answerValue;
                                                            return (
                                                                <button
                                                                    key={letter}
                                                                    type="button"
                                                                    aria-pressed={selected}
                                                                    onClick={() => setAnswers({ ...answers, [q.id]: answerValue })}
                                                                    className={`flex min-h-16 items-start gap-3 rounded-xl border p-3 text-left text-sm leading-relaxed transition ${selected ? 'border-red-500 bg-red-950/40 text-white ring-1 ring-red-500' : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-zinc-500 hover:bg-zinc-700'}`}
                                                                >
                                                                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black ${selected ? 'bg-red-600 text-white' : 'bg-zinc-700 text-zinc-200'}`}>{letter}</span>
                                                                    <span>{option}</span>
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="pt-4 flex items-center justify-between gap-2 border-t border-zinc-700">
                                    <button
                                        type="button"
                                        onClick={() => { setCurrentStep(1); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                                        className="text-sm font-bold text-zinc-200 py-2 hover:text-white"
                                    >
                                        ← Profile
                                    </button>

                                    <button
                                        type="button"
                                        onClick={handleProceedToMeeting}
                                        className="px-5 py-2.5 bg-gradient-to-r from-red-600 to-amber-500 text-white rounded-xl font-black text-xs uppercase tracking-widest shadow-md flex items-center gap-1.5 cursor-pointer"
                                    >
                                        <span>Move to Section 3</span>
                                        <ArrowRight className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* ===== STAGE 3: TRAINING VIDEOS ===== */}
                        {currentStep === 3 && (() => {
                            const activeVideo = trainingVideos.find(v => v.id === activeTrainingTab) || DEFAULT_TRAINING_VIDEOS[activeTrainingTab - 1];
                            const youtubeEmbed = getYouTubeEmbedUrl(activeVideo.video_url);
                            const driveEmbed = getDriveEmbedUrl(activeVideo.video_url);
                            const isDirectVideoFile = Boolean(
                                activeVideo.video_url && (
                                    activeVideo.file_name ||
                                    activeVideo.video_url.includes('/storage/v1/object/public/') ||
                                    activeVideo.video_url.match(/\.(mp4|webm|ogg|mov)(\?|$)/i)
                                )
                            );
                            const isCurrentWatched = watchedVideoIds.includes(activeTrainingTab);
                            const allWatched = watchedVideoIds.length === 3;

                            return (
                                <div className="space-y-5 rounded-3xl border border-zinc-700 bg-zinc-900 p-5 text-left text-white shadow-xl shadow-black/30 sm:p-8">
                                    {/* Header */}
                                    <div className="flex items-center justify-between pb-2 border-b border-zinc-700 flex-wrap gap-2">
                                        <div>
                                            <div className="flex items-center gap-1.5">
                                                <Video className="w-4 h-4 text-emerald-600" />
                                                <h3 className="text-sm font-black uppercase tracking-wider text-white">
                                                    Stage 3: Online Training *
                                                </h3>
                                            </div>
                                            <p className="text-xs text-zinc-300 font-medium mt-1">
                                                Tapusin ang bawat video para magpatuloy.
                                            </p>
                                        </div>
                                        <span className={`text-[9px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                                            allWatched
                                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                                : 'bg-amber-50 text-amber-800 border-amber-200'
                                        }`}>
                                            {watchedVideoIds.length}/3 Videos Completed
                                        </span>
                                    </div>

                                    {/* Progress Bar */}
                                    <div className="space-y-1">
                                        <div className="flex items-center justify-between text-[9px] font-black uppercase text-zinc-400">
                                            <span>Training Progress</span>
                                            <span className={allWatched ? 'text-emerald-600 font-bold' : 'text-amber-600'}>
                                                {Math.round((watchedVideoIds.length / 3) * 100)}%
                                            </span>
                                        </div>
                                        <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full transition-all duration-500"
                                                style={{ width: `${(watchedVideoIds.length / 3) * 100}%` }}
                                            />
                                        </div>
                                    </div>

                                    {/* Video Player Display */}
                                    <div className="rounded-2xl overflow-hidden border border-zinc-300 bg-black aspect-video relative flex items-center justify-center shadow-inner">
                                        {youtubeEmbed ? (
                                            <iframe
                                                src={youtubeEmbed}
                                                title={activeVideo.title}
                                                className="w-full h-full border-0"
                                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                                allowFullScreen
                                            />
                                        ) : driveEmbed ? (
                                            <iframe
                                                src={driveEmbed}
                                                title={activeVideo.title}
                                                className="w-full h-full border-0"
                                                allow="autoplay"
                                                allowFullScreen
                                            />
                                        ) : isDirectVideoFile ? (
                                            <video
                                                key={activeVideo.video_url}
                                                src={activeVideo.video_url}
                                                controls
                                                playsInline
                                                onEnded={() => handleMarkWatched(activeTrainingTab)}
                                                className="w-full h-full object-contain"
                                            />
                                        ) : activeVideo.video_url ? (
                                            <div className="p-6 text-center text-zinc-300 space-y-3">
                                                <Video className="w-10 h-10 mx-auto text-amber-400" />
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        window.open(activeVideo.video_url, '_blank', 'noopener,noreferrer');
                                                    }}
                                                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg active:scale-95 transition-all cursor-pointer"
                                                >
                                                    <ExternalLink className="w-4 h-4" />
                                                    <span>Open Video</span>
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="p-6 text-center text-zinc-400 space-y-2">
                                                <Video className="w-10 h-10 mx-auto text-zinc-500" />
                                                <p className="text-xs font-bold text-zinc-300">Video unavailable right now.</p>
                                            </div>
                                        )}
                                    </div>

                                    {/* Module Information */}
                                    <div className="space-y-1">
                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                            <span className="text-[9px] font-black uppercase tracking-wider text-emerald-300 bg-emerald-950 px-2 py-0.5 rounded border border-emerald-800">
                                                Module {activeTrainingTab} of 3
                                            </span>
                                            {isCurrentWatched && (
                                                <span className="text-[9px] font-black uppercase text-emerald-300 bg-emerald-950 px-2 py-0.5 rounded-full flex items-center gap-1">
                                                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                                    <span>Completed</span>
                                                </span>
                                            )}
                                        </div>
                                        <h4 className="text-sm font-black text-white leading-snug">
                                            {activeVideo.title}
                                        </h4>
                                    </div>

                                    {/* Next Module */}
                                    {activeTrainingTab < 3 && (
                                        <div className="flex justify-end">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (!isCurrentWatched) handleMarkWatched(activeTrainingTab);
                                                    setActiveTrainingTab((activeTrainingTab + 1) as 1 | 2 | 3);
                                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                                }}
                                                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-xs font-black uppercase tracking-wider text-white shadow-lg transition hover:bg-emerald-700"
                                            >
                                                <span>{isCurrentWatched ? `Move to Video ${activeTrainingTab + 1}` : `I watched this — Move to Video ${activeTrainingTab + 1}`}</span>
                                                <ChevronRight className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    )}

                                    {/* Bottom Navigation */}
                                    <div className="pt-4 flex items-center justify-between gap-2 border-t border-zinc-700">
                                        <button
                                            type="button"
                                            onClick={() => { setCurrentStep(2); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                                            className="text-sm font-bold text-zinc-300 py-2 cursor-pointer hover:text-white"
                                        >
                                            ← Back to Q&A
                                        </button>

                                        {activeTrainingTab === 3 && isCurrentWatched ? (
                                            <button
                                                type="button"
                                                disabled={loading}
                                                onClick={handleCompleteTrainingApplication}
                                                className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-black uppercase tracking-widest shadow-md flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                                            >
                                                {loading ? (
                                                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                                ) : (
                                                    <>
                                                        <CheckCircle2 className="w-4 h-4" />
                                                        <span>Done Watching</span>
                                                    </>
                                                )}
                                            </button>
                                        ) : activeTrainingTab === 3 ? (
                                            <button
                                                type="button"
                                                onClick={() => handleMarkWatched(activeTrainingTab)}
                                                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-md"
                                            >
                                                Finish Video 3
                                            </button>
                                        ) : (
                                            <span className="text-[10px] font-bold text-zinc-400">
                                                {3 - watchedVideoIds.length} video(s) remaining
                                            </span>
                                        )}
                                    </div>
                                </div>
                            );
                        })()}
                    </div>
                )}
            </main>

            {/* ===== COMPACT COMPLETION MODAL ===== */}
            <AnimatePresence>
                {showCompletionModal && completedApplicant?.application_code && (() => {
                    const { gmailUrl, mailtoUrl } = getEmailUrls(completedApplicant);
                    return (
                        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/70 backdrop-blur-sm animate-in fade-in">
                            <motion.div
                                initial={{ scale: 0.9, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.9, opacity: 0 }}
                                className="bg-white rounded-3xl border border-amber-200 p-5 sm:p-6 max-w-sm w-full shadow-2xl relative text-center space-y-3.5"
                            >
                                {/* Top-right Close Button */}
                                <button
                                    type="button"
                                    onClick={handleCloseCompletionModal}
                                    className="absolute top-3.5 right-3.5 w-7 h-7 rounded-full bg-zinc-100 hover:bg-zinc-200 text-zinc-500 hover:text-zinc-800 flex items-center justify-center transition-all cursor-pointer"
                                    aria-label="Close and return to hiring portal"
                                    title="Close and return to hiring portal"
                                >
                                    <X className="w-4 h-4" />
                                </button>

                                <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto shadow-inner">
                                    <CheckCircle2 className="w-7 h-7" />
                                </div>

                                <div>
                                    <span className="text-[9px] font-black uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                                        ✓ Saved to Database & Owner Portal
                                    </span>
                                    <h3 className="text-base sm:text-lg font-black text-zinc-950 mt-1">
                                        Application Submitted!
                                    </h3>
                                    <p className="text-[10px] text-zinc-500 mt-0.5 font-medium">
                                        Interview: {completedApplicant.meeting_date} at {completedApplicant.meeting_time}
                                    </p>
                                </div>

                                {/* Code Box */}
                                <div className="p-3 bg-zinc-950 text-white rounded-2xl space-y-1 shadow-sm">
                                    <span className="text-[8px] font-black uppercase tracking-wider text-amber-300 block">
                                        Your Application Code
                                    </span>
                                    <div className="text-xl font-black font-mono text-amber-400">
                                        {completedApplicant.application_code}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleCopyCode}
                                        className="text-[9px] font-bold text-zinc-300 hover:text-white underline pt-0.5 cursor-pointer"
                                    >
                                        {copiedCode ? '✓ Copied to Clipboard' : 'Copy Application Code'}
                                    </button>
                                </div>

                                {/* Auto-Redirect Notice & Send Buttons */}
                                <div className="p-3 bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200 rounded-2xl text-left text-xs space-y-2.5">
                                    <div className="flex items-center gap-2">
                                        <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                        <p className="text-[10px] text-zinc-800 font-bold leading-tight">
                                            Redirecting to Gmail to send your application details...
                                        </p>
                                    </div>

                                    <div className="space-y-1.5">
                                        <a
                                            href={gmailUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="w-full py-2.5 px-3 bg-gradient-to-r from-red-600 to-amber-600 text-white rounded-xl text-xs font-black uppercase tracking-wider text-center flex items-center justify-center gap-2 shadow-md hover:from-red-700 hover:to-amber-700 active:scale-95 transition-all"
                                        >
                                            <Send className="w-3.5 h-3.5" />
                                            <span>Send Details via Gmail Web</span>
                                        </a>

                                        <div className="grid grid-cols-2 gap-1.5">
                                            <a
                                                href={mailtoUrl}
                                                className="py-2 px-2 bg-white border border-zinc-200 hover:border-black text-zinc-800 rounded-xl text-[9px] font-black uppercase tracking-wider text-center flex items-center justify-center gap-1 active:scale-95 transition-all"
                                            >
                                                <Mail className="w-3 h-3 text-zinc-500" />
                                                <span>Open Mail App</span>
                                            </a>

                                            <button
                                                type="button"
                                                onClick={handleCopyEmail}
                                                className="py-2 px-2 bg-white border border-zinc-200 hover:border-black text-zinc-800 rounded-xl text-[9px] font-black uppercase tracking-wider text-center active:scale-95 transition-all cursor-pointer"
                                            >
                                                {copiedEmail ? '✓ Copied Email' : 'Copy Email'}
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={handleCloseCompletionModal}
                                    className="w-full py-2.5 bg-zinc-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm"
                                >
                                    Done / Back to Hiring Portal
                                </button>
                            </motion.div>
                        </div>
                    );
                })()}
            </AnimatePresence>

            {/* ===== STEP 3: WATCH 3 TRAINING VIDEOS MODAL ===== */}
            <AnimatePresence>
                {showTrainingModal && (() => {
                    const activeVideo = trainingVideos.find(v => v.id === activeTrainingTab) || DEFAULT_TRAINING_VIDEOS[activeTrainingTab - 1];
                    const youtubeEmbed = getYouTubeEmbedUrl(activeVideo.video_url);
                    const driveEmbed = getDriveEmbedUrl(activeVideo.video_url);
                    const isDirectVideoFile = Boolean(
                        activeVideo.video_url && (
                            activeVideo.file_name ||
                            activeVideo.video_url.includes('/storage/v1/object/public/') ||
                            activeVideo.video_url.match(/\.(mp4|webm|ogg|mov)(\?|$)/i)
                        )
                    );
                    const isCurrentWatched = watchedVideoIds.includes(activeTrainingTab);

                    return (
                        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/75 backdrop-blur-sm animate-in fade-in overflow-y-auto">
                            <motion.div
                                initial={{ scale: 0.92, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.92, opacity: 0 }}
                                className="bg-white rounded-3xl border border-zinc-200 max-w-xl w-full shadow-2xl relative overflow-hidden my-auto max-h-[92vh] flex flex-col"
                            >
                                {/* Header */}
                                <div className="p-4 bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white flex items-center justify-between shrink-0">
                                    <div className="flex items-center gap-2.5">
                                        <div className="p-2 bg-white/20 rounded-xl">
                                            <PlayCircle className="w-5 h-5 text-white" />
                                        </div>
                                        <div className="text-left">
                                            <div className="flex items-center gap-2">
                                                <h3 className="text-sm font-black uppercase tracking-wider">
                                                    Sales Consultant Training Videos
                                                </h3>
                                                <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-white text-emerald-800">
                                                    Step 3
                                                </span>
                                            </div>
                                            <p className="text-[10px] text-emerald-100 font-semibold">
                                                Panoorin ang 3 Video Modules para Makumpleto ang Training
                                            </p>
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => setShowTrainingModal(false)}
                                        className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center transition-all cursor-pointer"
                                        aria-label="Close"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>

                                {/* Progress Bar Header */}
                                <div className="px-4 py-2.5 bg-emerald-50/80 border-b border-emerald-100 space-y-1.5 shrink-0 text-left">
                                    <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
                                        <span className="text-emerald-950 flex items-center gap-1.5">
                                            <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                                            <span>Training Progress</span>
                                        </span>
                                        <span className="text-emerald-700">
                                            {watchedVideoIds.length} of 3 Videos Completed ({Math.round((watchedVideoIds.length / 3) * 100)}%)
                                        </span>
                                    </div>
                                    <div className="w-full h-2 bg-emerald-200/60 rounded-full overflow-hidden">
                                        <div
                                            className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full transition-all duration-500"
                                            style={{ width: `${(watchedVideoIds.length / 3) * 100}%` }}
                                        />
                                    </div>
                                </div>

                                {/* Tabs for Training 1, 2, 3 */}
                                <div className="p-2.5 bg-zinc-100/90 border-b border-zinc-200 grid grid-cols-3 gap-1.5 shrink-0">
                                    {[1, 2, 3].map((num) => {
                                        const isTabActive = activeTrainingTab === num;
                                        const isTabWatched = watchedVideoIds.includes(num);
                                        const isLocked = num > 1 && !watchedVideoIds.includes(num - 1);

                                        return (
                                            <button
                                                key={num}
                                                type="button"
                                                disabled={isLocked}
                                                onClick={() => { if (!isLocked) setActiveTrainingTab(num as 1 | 2 | 3); }}
                                                className={`p-2 rounded-xl text-left transition-all border ${
                                                    isLocked
                                                        ? 'bg-zinc-800 border-zinc-700 text-zinc-300 cursor-not-allowed opacity-60'
                                                        : isTabActive
                                                        ? 'bg-zinc-950 text-white border-zinc-950 shadow-sm ring-2 ring-emerald-500/40 cursor-pointer'
                                                            : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-200 cursor-pointer'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[10px] font-black uppercase tracking-wider block">
                                                        Video {num}
                                                    </span>
                                                    {isLocked ? (
                                                        <span className="text-[9px]">🔒</span>
                                                    ) : isTabWatched ? (
                                                        <span className="text-[9px] text-emerald-400 font-black">✓</span>
                                                    ) : (
                                                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                                                    )}
                                                </div>
                                                <span className={`text-[9px] font-bold block truncate mt-0.5 ${
                                                    isLocked ? 'text-zinc-300' : isTabWatched ? 'text-emerald-400 font-black' : isTabActive ? 'text-zinc-300' : 'text-zinc-500'
                                                }`}>
                                                    {isLocked ? 'Finish prev. video' : isTabWatched ? '✓ Done' : 'Watch Now'}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* Video Player & Details Body */}
                                <div className="p-4 overflow-y-auto space-y-3.5 text-left flex-1">
                                    {/* Video Player Display */}
                                    <div className="rounded-2xl overflow-hidden border border-zinc-300 bg-black aspect-video relative flex items-center justify-center shadow-inner">
                                        {youtubeEmbed ? (
                                            <iframe
                                                src={youtubeEmbed}
                                                title={activeVideo.title}
                                                className="w-full h-full border-0"
                                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                                allowFullScreen
                                            />
                                        ) : driveEmbed ? (
                                            <iframe
                                                src={driveEmbed}
                                                title={activeVideo.title}
                                                className="w-full h-full border-0"
                                                allow="autoplay"
                                                allowFullScreen
                                            />
                                        ) : isDirectVideoFile ? (
                                            <video
                                                key={activeVideo.video_url}
                                                src={activeVideo.video_url}
                                                controls
                                                playsInline
                                                onEnded={() => handleMarkWatched(activeTrainingTab)}
                                                className="w-full h-full object-contain"
                                            />
                                        ) : activeVideo.video_url ? (
                                            <div className="p-6 text-center text-zinc-300 space-y-3">
                                                <Video className="w-10 h-10 mx-auto text-amber-400" />
                                                <div className="space-y-1">
                                                    <p className="text-xs font-bold text-white">
                                                        Training Video Link Available
                                                    </p>
                                                    <p className="text-[10px] text-zinc-400 max-w-xs mx-auto truncate">
                                                        {activeVideo.video_url}
                                                    </p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        window.open(activeVideo.video_url, '_blank', 'noopener,noreferrer');
                                                        handleMarkWatched(activeTrainingTab);
                                                    }}
                                                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg active:scale-95 transition-all cursor-pointer"
                                                >
                                                    <ExternalLink className="w-4 h-4" />
                                                    <span>Click the Video Link to Continue</span>
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="p-6 text-center text-zinc-400 space-y-2">
                                                <Video className="w-10 h-10 mx-auto text-zinc-500" />
                                                <p className="text-xs font-bold text-zinc-300">
                                                    Video is being updated by Management
                                                </p>
                                                <p className="text-[10px] text-zinc-400 max-w-xs mx-auto">
                                                    Maaari mong basahin ang module description sa ibaba at i-click ang button sa ibaba upang i-mark bilang watched.
                                                </p>
                                            </div>
                                        )}
                                    </div>

                                    {/* Module Info */}
                                    <div className="space-y-1">
                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                            <span className="text-[9px] font-black uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                                Module {activeTrainingTab} of 3
                                            </span>
                                            {isCurrentWatched && (
                                                <span className="text-[9px] font-black uppercase text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full flex items-center gap-1">
                                                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                                    <span>Completed</span>
                                                </span>
                                            )}
                                        </div>
                                        <h4 className="text-sm font-black text-white leading-snug">
                                            {activeVideo.title}
                                        </h4>
                                        <p className="text-sm text-zinc-300 leading-relaxed font-medium">
                                            {activeVideo.description}
                                        </p>
                                    </div>

                                    {/* Mark as Watched & Navigation */}
                                    {activeTrainingTab < 3 && isCurrentWatched && (
                                        <div className="flex justify-end">
                                            <button
                                                type="button"
                                                onClick={() => setActiveTrainingTab((activeTrainingTab + 1) as 1 | 2 | 3)}
                                                className="px-3.5 py-2 bg-zinc-900 hover:bg-zinc-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                                            >
                                                <span>Watch Video {activeTrainingTab + 1}</span>
                                                <ChevronRight className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    )}
                                </div>

                                {/* Modal Footer */}
                                <div className="p-3 bg-zinc-50 border-t border-zinc-200 flex items-center justify-between shrink-0">
                                    <span className="text-[10px] text-zinc-500 font-bold">
                                        Step 3 of Hiring Process • SmartMenu
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setShowTrainingModal(false)}
                                        className="px-4 py-2 bg-white border border-zinc-300 hover:bg-zinc-100 text-zinc-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                                    >
                                        Close
                                    </button>
                                </div>
                            </motion.div>
                        </div>
                    );
                })()}
            </AnimatePresence>

            {/* Training completion confirmation and required email action */}
            <AnimatePresence>
                {showTrainingCompleteModal && (() => {
                    const { gmailUrl } = getTrainingCompletionEmailUrls();
                    return (
                        <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm">
                            <motion.div
                                initial={{ scale: 0.96, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.96, opacity: 0 }}
                                className="my-auto w-full max-w-md space-y-5 rounded-3xl border border-zinc-700 bg-zinc-900 p-6 text-center text-white shadow-2xl sm:p-8"
                            >
                                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
                                    <Award className="h-9 w-9" />
                                </div>
                                <div>
                                    <p className="text-xs font-black uppercase tracking-[0.18em] text-emerald-400">All requirements completed</p>
                                    <h3 className="mt-2 text-2xl font-black tracking-tight">Congratulations!</h3>
                                    <p className="mt-2 text-sm leading-relaxed text-zinc-300">Natapos mo ang lahat ng training videos. Ipadala ang completion message para ma-notify ang SmartMenu team.</p>
                                </div>

                                <div className="space-y-2 rounded-2xl border border-zinc-700 bg-zinc-800 p-4 text-left text-sm">
                                    <p><span className="font-bold text-zinc-400">Name:</span> <span className="font-semibold text-white">{applicantTrainingName || fullName || 'N/A'}</span></p>
                                    <p><span className="font-bold text-zinc-400">Email:</span> <span className="font-semibold text-white">{email || 'N/A'}</span></p>
                                    <p><span className="font-bold text-zinc-400">Phone:</span> <span className="font-semibold text-white">{phoneNumber || 'N/A'}</span></p>
                                </div>

                                <div className="rounded-2xl border border-zinc-700 bg-zinc-800 p-4 text-left text-sm text-zinc-200">
                                    {[1, 2, 3].map((module) => (
                                        <p key={module} className="flex items-center gap-2 py-1">
                                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                                            Video {module} completed
                                        </p>
                                    ))}
                                </div>

                                <a
                                    href={gmailUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={() => {
                                        void handleSendTrainingMessage();
                                        setShowTrainingCompleteModal(false);
                                    }}
                                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-4 text-sm font-black uppercase tracking-wide text-white shadow-lg shadow-emerald-900/30 transition hover:bg-emerald-700 active:scale-[0.98]"
                                >
                                    <Send className="h-5 w-5" />
                                    Send Completed Message by Email
                                </a>
                                <p className="text-xs text-zinc-400">Magbubukas ang pre-filled email. I-check ang details at pindutin ang Send.</p>
                            </motion.div>
                        </div>
                    );
                })()}
            </AnimatePresence>

            {!showApplicationForm && (
                <footer className="mt-10 border-t border-zinc-800 bg-zinc-900 px-4 py-8 text-center">
                    <p className="text-xs font-black text-white uppercase tracking-wider">
                        Interested? Message us to apply!
                    </p>
                    <p className="text-[9px] font-bold text-zinc-400 uppercase tracking-widest">
                        SmartMenu · Growing Restaurants. Together.
                    </p>
                </footer>
            )}
        </div>
    );
};

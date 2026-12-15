import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

const STATUS_LABELS = {
  ready: 'Ready when you are',
  speaking: 'Speaking',
  paused: 'Speech paused',
  listening: 'Listening to you',
  thinking: 'Thinking through your answer',
  complete: 'Interview complete',
};

function AudioWave({ active }) {
  return (
    <div className="flex h-7 items-center justify-center gap-1" aria-hidden="true">
      {[10, 18, 13, 24, 15, 20, 9].map((height, index) => (
        <motion.span
          key={index}
          className="w-1 rounded-full bg-indigo-300"
          animate={active ? { height: [5, height, 7, height * 0.6] } : { height: 4 }}
          transition={{ duration: 0.65, repeat: active ? Infinity : 0, delay: index * 0.07, ease: 'easeInOut' }}
        />
      ))}
    </div>
  );
}

export default function AIInterviewerAvatar({ status = 'ready' }) {
  const [blinking, setBlinking] = useState(false);
  const speaking = status === 'speaking';

  useEffect(() => {
    let timeout;
    let active = true;
    const blink = () => {
      if (!active) return;
      setBlinking(true);
      timeout = setTimeout(() => {
        setBlinking(false);
        timeout = setTimeout(blink, 2400 + Math.random() * 1800);
      }, 130);
    };
    timeout = setTimeout(blink, 1800);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, []);

  return (
    <div className="flex flex-col items-center text-center">
      <motion.div
        animate={{ y: speaking ? [0, -2, 0] : [0, -3, 0], rotate: speaking ? [0, 0.5, 0] : [0, -0.5, 0] }}
        transition={{ duration: speaking ? 0.7 : 4.5, repeat: Infinity, ease: 'easeInOut' }}
        className={`relative h-44 w-44 rounded-full p-1.5 shadow-2xl transition-shadow sm:h-52 sm:w-52 ${
          speaking ? 'shadow-indigo-500/30' : 'shadow-black/40'
        }`}
        style={{ background: 'linear-gradient(145deg, #818cf8, #c084fc 52%, #38bdf8)' }}
        role="img"
        aria-label="Animated AI interviewer avatar"
      >
        <div className="h-full w-full overflow-hidden rounded-full border-4 border-[#11102b] bg-[#dbeafe]">
          <svg viewBox="0 0 200 200" className="h-full w-full" aria-hidden="true">
            <defs>
              <linearGradient id="avatar-bg" x1="0" x2="1" y1="0" y2="1">
                <stop offset="0" stopColor="#dbeafe" />
                <stop offset="1" stopColor="#e9d5ff" />
              </linearGradient>
              <linearGradient id="avatar-shirt" x1="0" x2="1" y1="0" y2="1">
                <stop offset="0" stopColor="#312e81" />
                <stop offset="1" stopColor="#4f46e5" />
              </linearGradient>
            </defs>
            <rect width="200" height="200" fill="url(#avatar-bg)" />
            <circle cx="160" cy="38" r="22" fill="#fff" opacity=".35" />
            <path d="M27 200c5-38 30-58 73-58s68 20 73 58H27z" fill="url(#avatar-shirt)" />
            <path d="M78 141l22 24 22-24-9-15H87z" fill="#f3b99f" />
            <ellipse cx="100" cy="83" rx="47" ry="56" fill="#f6c6aa" />
            <path d="M53 82c-5-42 17-64 49-64 30 0 50 21 47 61-9-9-14-19-17-31-18 17-44 24-78 23z" fill="#27243c" />
            <path d="M53 80c-3 23 0 40 8 52-17-10-25-30-22-52 2-36 24-63 63-63 24 0 43 12 52 34-16-18-33-23-54-20-26 3-39 19-47 49z" fill="#27243c" />
            <motion.ellipse cx="82" cy="89" rx="3.5" ry="4.3" fill="#302b3d" animate={{ scaleY: blinking ? 0.12 : 1 }} transition={{ duration: 0.08 }} />
            <motion.ellipse cx="119" cy="89" rx="3.5" ry="4.3" fill="#302b3d" animate={{ scaleY: blinking ? 0.12 : 1 }} transition={{ duration: 0.08 }} />
            <path d="M72 79c6-4 13-4 19-1M110 78c6-3 13-3 19 1" fill="none" stroke="#44364a" strokeLinecap="round" strokeWidth="2.5" />
            <path d="M99 91c-2 10-5 16-2 18 2 2 5 2 8 0" fill="none" stroke="#d4937c" strokeLinecap="round" strokeWidth="2" />
            <motion.ellipse
              cx="101"
              cy="120"
              rx="9"
              fill="#9f4d5b"
              animate={speaking ? { ry: [2, 6, 2, 4], scaleX: [1, 0.82, 1] } : { ry: 2, scaleX: 1 }}
              transition={{ duration: 0.48, repeat: speaking ? Infinity : 0, ease: 'easeInOut' }}
            />
            <path d="M62 105c5 3 10 4 15 3M124 108c5 1 10 0 15-3" fill="none" stroke="#e9a38e" strokeLinecap="round" strokeWidth="2" opacity=".6" />
          </svg>
        </div>
        <span className={`absolute bottom-3 right-2 h-4 w-4 rounded-full border-[3px] border-[#11102b] ${
          status === 'listening' ? 'bg-emerald-400' : status === 'thinking' ? 'bg-amber-400' : 'bg-indigo-300'
        }`} />
      </motion.div>

      <h2 className="mt-4 text-lg font-semibold text-white">AI Interviewer</h2>
      <p className="mt-1 text-sm text-slate-400" aria-live="polite">
        {STATUS_LABELS[status] || STATUS_LABELS.ready}
      </p>
      <div className="mt-2 h-7">
        <AudioWave active={speaking} />
      </div>
    </div>
  );
}

// How much each muscle is thickened for the athlete's build (metres, along the surface). Shared by BodyScene and
// tools/bake_body_ao.mjs (plain JS so Node can import it).
/** @param {string} n part name @returns {number} */
export function muscleBulk(n) {
        if (/tendon|aponeuros|retinacul|fascia|ligament|linea alba|iliotibial|galea|epicranial/i.test(n)) return 0.0005;
        if (/deltoid/i.test(n)) return 0.013;
        if (/pectoralis major/i.test(n)) return 0.011;
        if (/masseter/i.test(n)) return 0.008;                                   // the jawline
        if (/biceps brachii|triceps brachii|trapezius/i.test(n)) return 0.0095;
        if (/brachialis/i.test(n)) return 0.006;
        if (/rectus abdominis/i.test(n)) return 0.005;                            // the six-pack
        if (/latissimus|rectus femoris|vastus|gastrocnemius|gluteus maximus|teres major|infraspinatus/i.test(n)) return 0.0075;
        if (/brachioradialis|serratus anterior|abdominal oblique|soleus|sternocleidomastoid|sartorius|adductor longus|gracilis|extensor carpi|flexor carpi|tibialis anterior/i.test(n)) return 0.004;
        if (/temporalis|zygomaticus|buccinator/i.test(n)) return 0.0015;
        return 0.0013;
}

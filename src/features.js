// Features: modes and systems that plug into the game without main.js having to know each of them.
//
// A feature is an object made with the game (`new Nemesis(game)`), listed in feature-list.js. Whatever of
// the following it has is used; everything is optional. `game[feature.key]` is the feature itself.
//
//   key            short name; the feature is reachable as game[key]
//   modes          { <modeKey>: { name, call, run?, card?: { glyph, title, text }, tokens? } }  modes it owns
//                  (run: scored, death ends it; card: a card in the main menu; tokens: attackers at once)
//                  (nemesis: true = whoever fells the player here is remembered and nemeses return in it, see nemesis.js;
//                  'manual' = remembered, but one only comes when the mode calls game.nemesis.spawn itself)
//
//   ui()                         once, after the menus exist: build panels, add sections to game.menu.el
//   prewarm(group)               once at load: add one of every model / material it will ever show to `group`,
//                                so no shader is built and no texture uploaded in the middle of play
//   menu()                       the dōjō menu (game.menu) was opened or redrawn: honour or purchases may have changed
//   wipe()                       the player deletes all progress
//   base()                       the player's base values were just rebuilt (Perks.reset, also mid-run through
//                                Perks.rebase): put lasting bonuses back on top (game.perk, player.postureMax ...)
//   record(mode)                 text for the record line on the mode's card in the main menu
//
//   enter(mode) / leave(mode)    a mode it owns was switched on / off (leave: take everything away again)
//   reset()                      the arena is being reset (any mode): drop whatever was put into it
//   spawn(first)                 owner only: fill the arena for its mode (instead of the built-in waves)
//   run(dt)                      owner only, run modes: its own clock (instead of the built-in wave logic)
//   endRun(now)                  owner only: the run is over; return the line shown on the death screen
//
//   update(dt, liveDt, frame)    every frame (dt: game time, 0 while frozen; liveDt: real time, 0 while halted)
//   keys(pressed)                keys pressed this frame; return true when the digits were used up
//   camera(dt)                   return true when it placed the camera itself
//
//   fighter(k, team, type)       someone was just spawned through game.spawnFighter
//   moveset(k, def)              return the moveset (shaped like MOVESETS[key]) a human fighter cuts from, or nothing
//   attack(k, a, ctl)            a human fighter just began a cut: `a` is the running attack and may be changed (windDur,
//                                strikeDur, recoverDur, power, heavy, noCharge: no charged blow, chargeTime: seconds to charge)
//   swing(k, heavy)              a cut goes into its strike
//   guard(D, A, how)             A's blow met D's guard: how = 'deflect' | 'slip' | 'block'
//   damage(raw, k, attacker, zone, kind)   return the severity to use (a multiplier point for wounds)
//   hit(k, attacker, sev, zone, kind, ev)  k was wounded (attacker may be null: a thrown thing, fire)
//   block(p, k, attacker)        return the chance (0..1) that opponent k gets his guard up against the attack he sees coming
//   aiCut(brain, name)           an opponent begins an attack: return the cut (a name in ATTACKS) he makes instead of `name`, or nothing
//   aiDodge(p, k, attacker)      return the chance (0..1) that opponent k steps out of the attack he sees coming
//   dodge(k, perfect)            someone stepped out of a blow
//   kill(e)                      an opponent (team 1) was counted as defeated
//   death(k, point)              anyone died
//   down()                       the player went down (once each time)
//   stands()                     the player is down: return true when someone else carries the fight on (a second
//                                human): then it does not count as down — no end of the run, no restart, no down()
//   tokens(team)                 return how many of that side may attack at once (or nothing)
//   mind(brain, dt)              return true when it thought for this opponent this frame (wrote k.intent itself, as
//                                Brain.update would): the Brain then does nothing. Asked once the fighter is on his feet
//                                and neither held nor bound (stealth.js: a guard who has noticed nothing does not fight)
//   finisher(k)                  return an opponent k may finish with one blow right now although his guard is not
//                                broken (asked first by game.findFinisherTarget, every frame: keep it cheap)
//   hush(k, kind)                return true to keep k's voice down this once (kind as in game.cryOut)
//   unshaken(k)                  return true when opponent k does not lose heart at what just happened near him
//                                (asked by game.spreadFear for everyone in reach: he has noticed nothing of it)
//
// What a feature may reach into besides the hooks: `PERKS` (extras.js, exported for journey.js: a run that outlives a
// reset of the yard puts its upgrades back by name through `game.perks.picked` + `rebase()`).
//
// Fields on a fighter that a feature may set (the fighter itself never does):
//   k.leftHand     a point in the fighter's own frame (as POSES in combat.js) the left hand goes to instead of the
//                  long grip or hanging free: something is carried in it (the second sword of schools.js)
//   k.bothSides    his guard has no wrong side (main.js guardHit)
//   k.sneak        creeping: he sits deep in the knees and moves at half the pace (samurai.js)
//   k.relaxed      stands upright, not in the fighting crouch (the player's controller sets it with the sword sheathed;
//                  a feature may set it on an opponent it thinks for)
//
// Rules for a feature (they are what keeps the game fluid): no object made per frame (keep scratch vectors),
// no DOM write unless the text really changed, no material / geometry / texture made after load that prewarm
// did not show, and everything it puts into the scene, the physics world or the page is gone after reset().

export class Features {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.owner = Object.create(null);      // mode key → the feature that owns it
    this.cache = Object.create(null);      // hook name → the features that have it
  }

  add(f) {
    this.list.push(f);
    this.cache = Object.create(null);
    if (f.key && this.game[f.key] === undefined) this.game[f.key] = f;
    for (const key in f.modes || {}) { this.owner[key] = f; this.game.modes[key] = { ...f.modes[key], owner: f }; }
    return f;
  }

  having(name) {
    let l = this.cache[name];
    if (!l) { l = this.cache[name] = this.list.filter((f) => typeof f[name] === 'function'); }
    return l;
  }

  /** Tell every feature that listens. */
  call(name, a, b, c, d, e, f) {
    const l = this.cache[name] || this.having(name);
    for (let i = 0; i < l.length; i++) l[i][name](a, b, c, d, e, f);
  }

  /** The first answer that is one (not undefined, null or false). */
  ask(name, a, b, c, d) {
    const l = this.cache[name] || this.having(name);
    for (let i = 0; i < l.length; i++) { const r = l[i][name](a, b, c, d); if (r !== undefined && r !== null && r !== false) return r; }
    return undefined;
  }

  /** A value handed through every feature in turn; each returns what it makes of it. */
  pass(name, value, a, b, c, d) {
    const l = this.cache[name] || this.having(name);
    for (let i = 0; i < l.length; i++) { const r = l[i][name](value, a, b, c, d); if (typeof r === 'number' && Number.isFinite(r)) value = r; }
    return value;
  }

  /** The feature that owns the mode being played, if any. */
  get current() { return this.owner[this.game.mode] || null; }
}

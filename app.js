(async () => {
/* The questions, and what you've done so far */
let PROBS, DRILLS, CONSTJ, LECTURES, SAVED;
try {
  [{ PROBS, DRILLS, CONSTJ, LECTURES }, SAVED] = await Promise.all(['api/content', 'api/state'].map(u => fetch(u).then(r => r.json())));
} catch (e) {
  document.querySelector('#main .lede').textContent = 'The study hub isn\u2019t running. Start it again, then reload this page.';
  return;
}

new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true})

/* ---------- Progress: kept in this browser and in progress.json on this computer ---------- */
const HEADERS = { 'Content-Type': 'application/json', 'X-EECS280-Hub': '1' };
const SYNC = (function(){
  const P = 'e280.', TK = 'e280.__t';
  const mem = new Map(), dirty = new Set(), subs = [];
  let times = {}, timer = null, sending = false, state = '';
  try { times = JSON.parse(localStorage.getItem(TK)) || {}; } catch (e) {}
  const lget = k => { try { return localStorage.getItem(P + k); } catch (e) { return null; } };
  const lset = (k, v) => { try { v == null ? localStorage.removeItem(P + k) : localStorage.setItem(P + k, v); } catch (e) {} };
  const saveT = () => { try { localStorage.setItem(TK, JSON.stringify(times)); } catch (e) {} };
  const LABEL = { saved: '✓ Saved', saving: 'Saving…', offline: 'Study hub stopped · kept in this browser' };
  function show(s){
    state = s; const el = document.getElementById('syncst');
    el.textContent = LABEL[s]; el.classList.toggle('err', s === 'offline');
    el.title = s === 'offline' ? 'Start the study hub again. Your changes will be saved then.' : 'Saved in progress.json on this computer.';
  }
  function get(k){ return mem.has(k) ? mem.get(k) : lget(k); }
  function set(k, v){
    v = v == null ? null : String(v);
    if (get(k) === v) return;
    mem.set(k, v); lset(k, v); times[k] = Date.now(); saveT();
    dirty.add(k); if (state !== 'offline') show('saving'); later(800);
  }
  function later(ms){ clearTimeout(timer); timer = setTimeout(send, ms); }
  async function send(leaving){
    clearTimeout(timer);
    if (!dirty.size || (sending && leaving !== true)) return;
    const keys = [...dirty], body = {}; keys.forEach(k => { body[k] = { v: get(k), t: times[k] }; }); dirty.clear(); sending = true;
    try {
      const text = JSON.stringify(body);
      const r = await fetch('api/state', { method: 'POST', headers: HEADERS, body: text, keepalive: leaving === true && text.length < 15000 });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      sending = false; if (dirty.size) later(0); else show('saved');
    } catch (e) { sending = false; keys.forEach(k => dirty.add(k)); show('offline'); later(4000); }
  }
  // Take anything newer from progress.json; send back anything newer here.
  function merge(saved){
    let changed = false;
    for (const [k, x] of Object.entries(saved)) {
      if (x.t > (times[k] || 0)) { if (get(k) !== x.v) changed = true; mem.set(k, x.v); lset(k, x.v); times[k] = x.t; dirty.delete(k); }
    }
    for (const k of Object.keys(times)) if (times[k] > (saved[k] ? saved[k].t : 0)) dirty.add(k);
    saveT();
    if (dirty.size) { show('saving'); later(0); } else show('saved');
    return changed;
  }
  async function pull(){
    try { if (merge(await (await fetch('api/state')).json())) subs.forEach(f => f()); } catch (e) { show('offline'); later(4000); }
  }
  function keys(prefix){
    const out = new Set(mem.keys());
    try { for (let i = 0; i < localStorage.length; i++) { const n = localStorage.key(i); if (n.startsWith(P) && n !== TK) out.add(n.slice(P.length)); } } catch (e) {}
    return [...out].filter(k => k.startsWith(prefix) && get(k) != null);
  }
  addEventListener('pagehide', () => send(true));
  document.addEventListener('visibilitychange', () => { document.visibilityState === 'hidden' ? send(true) : pull(); });
  return { get, set, keys, merge, onRemote: f => subs.push(f) };
})();
SYNC.merge(SAVED);

/* ---------- Flags ---------- */
var FLAG = {
  on: id => !!SYNC.get('f.' + id),
  btn: id => { const on = !!SYNC.get('f.' + id); return `<button type="button" class="flagb" data-flag="${String(id).replace(/"/g,'')}" aria-pressed="${on}" title="Flag for review">${on ? '⚑ Flagged' : '⚐ Flag'}</button>`; },
  count: () => SYNC.keys('f.').length,
  badge: () => { const b = document.getElementById('flagn'); if (b) { const n = FLAG.count(); b.textContent = n ? String(n) : ''; } },
  paint: id => document.querySelectorAll('[data-flag]').forEach(b => { if (b.dataset.flag !== id) return; const on = FLAG.on(id); b.setAttribute('aria-pressed', on); b.textContent = on ? '⚑ Flagged' : '⚐ Flag'; const qi = b.closest('.qi'); if (qi) qi.classList.toggle('flagged', on); })
};
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-flag]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const id = b.dataset.flag; SYNC.set('f.' + id, FLAG.on(id) ? null : String(Date.now()));
  FLAG.paint(id); FLAG.badge();
  const row = b.closest('[data-rvflag]'); if (row && !FLAG.on(id)) row.remove();
}, true);
FLAG.badge();

/* ---------- Copy a question, with everything about it, to paste into an AI chat ---------- */
const ASK = (function(){
  const RULES = 'You are a patient tutor for EECS 280 (Programming and Data Structures in C++17) at the University of Michigan. ' +
    'A student is working on one practice question from their study hub and is asking you about it. Everything about the question is below. ' +
    'Rules: answer what they asked, concisely (usually under 200 words unless they ask for depth). Use Markdown sparingly: short paragraphs, bullet lists, and ```cpp code blocks. ' +
    'If the context says the answer has NOT been revealed yet, do not give away the final answer or full solution unless the student explicitly asks for it; nudge them with hints and questions instead. ' +
    'If it has been revealed, explain freely. Tie explanations to what actually happens in memory or at compile time when that helps (stack vs heap, object lifetime, copies, pointers). ' +
    'If their code or answer is wrong, point to the specific line or choice and why. The answer key below was verified by compiling, so trust it over your own guess.';

  function mount(host, id, ctxFn, chips){
    if (!host) return;
    const w = document.createElement('div'); w.className = 'askw';
    w.innerHTML = '<button type="button" class="askbtn" aria-expanded="false">\u2726 Ask an AI about this question</button>' +
      '<div class="askp" hidden><div class="askq"></div>' +
      '<form class="askf"><textarea rows="1" placeholder="Or type your own question\u2026" aria-label="Your question"></textarea><button type="submit">Copy</button></form>' +
      '<div class="askfoot"><span aria-live="polite">Copies the question, your answer or code, and tutor instructions. Paste it into Claude, Kimi or any AI chat.</span></div></div>';
    host.appendChild(w);
    const btn = w.querySelector('.askbtn'), panel = w.querySelector('.askp'), ta = w.querySelector('textarea'), foot = w.querySelector('.askfoot span');
    (chips || ['Explain the answer', 'Give me a hint', 'Why is my answer wrong?', 'What concept is this testing?']).forEach(t => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => copy(t); w.querySelector('.askq').appendChild(b); });
    btn.onclick = () => { panel.hidden = !panel.hidden; btn.setAttribute('aria-expanded', !panel.hidden); if (!panel.hidden) ta.focus(); };
    ta.onkeydown = ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); w.querySelector('.askf').requestSubmit(); } };
    w.querySelector('.askf').onsubmit = ev => { ev.preventDefault(); if (ta.value.trim()) copy(ta.value.trim()); };
    async function copy(q){
      const text = RULES + '\n\n=== THE QUESTION (current state) ===\n' + ctxFn().slice(0, 60000) + '\n=== END ===\n\nThe student asks: ' + q;
      w.querySelector('.askall')?.remove();
      try { await navigator.clipboard.writeText(text); foot.textContent = '\u2713 Copied \u201c' + q + '\u201d with the whole question. Paste it into your AI chat.'; }
      catch (e) {
        foot.textContent = 'The browser didn\u2019t allow copying. The text is selected below: press \u2318C.';
        const all = document.createElement('textarea'); all.className = 'ws-in askall'; all.readOnly = true; all.rows = 5; all.value = text; all.setAttribute('aria-label', 'Text to copy');
        panel.appendChild(all); all.select();
      }
    }
  }
  function verdictText(v){
    if (!v) return 'Not run yet.';
    let s = 'Verdict: ' + v.verdict + (v.total ? ' (' + v.pass + '/' + v.total + ' checks passed)' : '');
    const bad = (v.checks || []).filter(c => !c.ok).map(c => '  failed: ' + c.expr); if (bad.length) s += '\n' + bad.slice(0, 15).join('\n');
    if (v.why || v.mem) s += '\n' + (v.why || v.mem) + (v.spot ? ' (' + v.spot.file + ' line ' + v.spot.line + ')' : '');
    if (v.leak) s += '\nMemory leak: ' + v.leak;
    if (!v.compiled && v.diag) s += '\nCompiler output:\n' + String(v.diag).replace(/\x1b\[[0-9;]*m/g,'').slice(0, 3000);
    if (v.out) s += '\nProgram output:\n' + String(v.out).slice(0, 1500);
    if (v.stderr) s += '\nStderr:\n' + String(v.stderr).slice(0, 1500);
    return s;
  }
  return { mount, verdictText };
})();

/* ---------- Roadmap: phases → concepts. Every cite is a section of the uploaded notes (book page numbers). ---------- */
const PHASES = [
{ id:"ph0", n:"0", t:"Toolchain first", weeks:"Week 1 (before Project 1)",
  goal:"Be able to compile, run, test and debug a multi-file program from the terminal before you write real code.",
  concepts:[
  {t:"The compilation process", c:"§5.2 The Compilation Process, p.20",
   what:"g++ turns each .cpp file into an object file, then the linker joins them into one executable. Headers are never compiled on their own: #include pastes them into each .cpp.",
   deep:"Three stages, three kinds of error. Preprocessor: missing header file. Compiler: syntax and type errors inside one .cpp. Linker: a function declared and called but defined nowhere (\"undefined reference\") or defined twice (\"multiple definition\").",
   java:"javac compiles each class and the JVM loads classes lazily at run time. C++ resolves every function call at build time, so a missing definition fails the build, not the run.",
   trap:"Passing a .hpp file to g++, or #including a .cpp file. Only .cpp files go on the command line.",
   sims:["build"], probs:[]},
  {t:"Build flags that catch bugs for you", c:"§5.2 The Compilation Process, p.20",
   what:"The course command is g++ --std=c++17 -pedantic -g -Wall -Werror. -Wall -Werror makes every warning a hard error; -g keeps line numbers for the debugger.",
   deep:"Add -fsanitize=address,undefined while developing. AddressSanitizer reports use-after-free, double delete, out-of-bounds and leaks at the exact line; it turns silent undefined behavior into a loud crash.",
   java:"Java checks array bounds and null at run time for you. C++ does not, by design: it trades safety checks for speed. Sanitizers bring the checks back during development.",
   trap:"Ignoring warnings like \"unused variable\" or \"comparison of signed and unsigned\": they are often real bugs.",
   sims:["build"], probs:[]},
  {t:"Testing mindset", c:"§6 Testing, p.24–25",
   what:"Unit tests check one function; system tests check the whole program. Write simple cases, edge cases and only valid tests (none that break a REQUIRES clause).",
   deep:"The small scope hypothesis: small, hand-checkable cases catch most bugs. Fewer, meaningfully different tests beat many redundant ones. Autograders hunt your tests with buggy implementations: each test should kill a plausible bug.",
   java:"Same idea as JUnit. In 280 you use the course's small unit-test framework (TEST(...), ASSERT_EQUAL).",
   trap:"Testing only the average case. Ties, empty-ish inputs (size 1), boundaries and duplicates are where points go.",
   sims:[], probs:["mode","median"]}
  ]},
{ id:"ph1", n:"1", t:"Foundations and the machine model", weeks:"Weeks 1–3 · Lectures 1–5 · Project 1",
  goal:"Read any small C++ program and draw its memory: every object, its address, its lifetime, and which names refer to it.",
  concepts:[
  {t:"Static typing and value semantics", c:"§2 C++ Fundamentals, p.4; §37.2 Static Typing, p.267; §37.4 Value Semantics, p.271",
   what:"Every variable has a type fixed at compile time. A variable of class type is the object itself, not a handle to one.",
   deep:"Assignment and parameter passing copy the bytes of the object (by calling its copy constructor or assignment operator). That is why a function taking std::vector<int> by value copies the whole vector.",
   java:"In Java, Point p = q; copies a reference; both names see one object. In C++, Point p = q; makes a second, independent Point.",
   trap:"Expecting a function to modify a struct or vector passed by value.",
   sims:["stack"], probs:["two-sum","dedup-sorted"]},
  {t:"Types, arithmetic and conversions", c:"§3 Types, p.9; §3.1 Arithmetic and Comparisons, p.10; §3.2 Library Types, p.12",
   what:"int, double, bool, char, std::string, std::vector, std::pair. Integer division truncates; mixing int and double promotes to double.",
   deep:"Built-in types (int, double, pointers) left uninitialized hold whatever bits were in that memory: an indeterminate value. size_t is unsigned, so v.size() - 1 on an empty vector is a huge number.",
   java:"Java zero-initializes fields and forbids reading uninitialized locals. C++ allows it and gives garbage.",
   trap:"for (int i = 0; i < v.size() - 1; ++i) on an empty vector.",
   sims:[], probs:[]},
  {t:"Control structures", c:"§4 Control Structures, p.15",
   what:"if, while, for, range-based for, switch: nearly identical to Java.",
   deep:"Any value that converts to bool can be a condition: pointers (null is false), ints (0 is false). while (*p) on a C-string relies on this.",
   java:"Java insists on a boolean. if (x = 0) compiles in C++ (assigns, then tests 0) — -Wall catches it.",
   trap:"Using = for ==.",
   sims:[], probs:[]},
  {t:"Procedural abstraction and RMEs", c:"§5 Procedural Abstraction, p.18; §5.3 Specification Comments (RMEs), p.21; §5.4 Properties of Procedural Abstraction, p.23",
   what:"A function's interface (declaration + REQUIRES / MODIFIES / EFFECTS comment) says what it does; the body says how.",
   deep:"REQUIRES is a contract: if the caller breaks it, the behavior is undefined and the function owes nothing. Good abstractions are substitutable (swap the body, callers unaffected) and local (understandable without reading other bodies).",
   java:"Like Javadoc with preconditions, but enforced only by assert and discipline.",
   trap:"Writing tests that violate REQUIRES. They are invalid tests.",
   sims:[], probs:["median"]},
  {t:"Header and source files", c:"§5.1 Code Organization in C++, p.19",
   what:"Declarations go in .hpp, definitions in .cpp. Other files #include the header to learn the interface.",
   deep:"Each .cpp is compiled alone, knowing only what its includes declare. The linker later matches each call to its one definition.",
   java:"Java has no headers: the class file is the interface. C++ separates them so compilation can be parallel and independent.",
   trap:"Defining a non-inline function in a header that two .cpp files include: multiple definition at link time.",
   sims:["build"], probs:[]},
  {t:"Machine model: objects, addresses, lifetime", c:"§7 Machine Model I, p.26",
   what:"An object is a region of memory with a type, an address and a lifetime. A variable is a name for an object.",
   deep:"Local variables have automatic storage duration: created when execution reaches the definition, destroyed when the block ends. The name's scope and the object's lifetime are different ideas.",
   java:"Java hides addresses entirely. Here you will print them, store them and do arithmetic on them.",
   trap:"Thinking a variable and its object are the same thing. A reference is a second name for one object; a pointer is a separate object holding an address.",
   sims:["stack"], probs:[]},
  {t:"Pointers and references", c:"§7.1 Pointers, p.30; Pointers and References",
   what:"int *p = &x; stores x's address; *p is x. int &r = x; makes r another name for x.",
   deep:"A pointer is an object of its own (it has an address, can change, can be null). A reference is not an object you can reseat: it is bound once at initialization. Compilers usually implement references as pointers, but the language rules differ.",
   java:"Every Java object variable is a pointer you cannot do arithmetic on, that is auto-dereferenced with the dot. C++ makes the dereference explicit: p->x means (*p).x.",
   trap:"int *a, b; declares one pointer and one int.",
   sims:["stack","pointers"], probs:["swap-three-ways"]},
  {t:"Pointer errors", c:"§8.1 Pointer Errors, p.34",
   what:"Dereferencing null, uninitialized or dangling pointers is undefined behavior.",
   deep:"Undefined behavior means the standard places no requirements: the program may crash, print garbage, or seem to work today and fail at grading. Returning the address of a local creates a dangling pointer.",
   java:"Java throws NullPointerException. C++ may silently corrupt memory instead.",
   trap:"Returning &local or a reference to a local.",
   sims:["stack","heap"], probs:[]},
  {t:"Function calls and the call stack", c:"§8.2 Function Calls and the Call Stack, p.37; Function-Call Process",
   what:"Each call pushes an activation record (frame) holding parameters and locals; return pops it.",
   deep:"Parameters are initialized from arguments: by-value params are copies in the new frame; reference params bind to the caller's objects. When the frame pops, its objects are destroyed.",
   java:"Same stack model, but Java objects always live on the heap. In C++ a whole struct or vector object can live inside a frame.",
   trap:"Assuming a by-value parameter change leaks out.",
   sims:["stack","recursion"], probs:["swap-three-ways"]}
  ]},
{ id:"ph2", n:"2", t:"Data abstraction and object-oriented C++", weeks:"Weeks 3–7 · Lectures 6–10 · Projects 2 and 3",
  goal:"Design types whose invariants nobody outside can break, and use inheritance and virtual functions deliberately.",
  concepts:[
  {t:"const correctness", c:"§9 The const Keyword, p.43; §9.1 References and const; §9.2 Pointers and const, p.44; §9.3 const Conversions, p.45",
   what:"const int *p: can't change the int through p. int *const p: can't change p. const int &r: read-only alias.",
   deep:"Read declarations right to left: int *const p is 'p is a const pointer to int'. Adding const in a conversion is always allowed; removing it is not. A const member function gets this as a pointer-to-const.",
   java:"Java's final only freezes the variable, never the object. C++ const can protect the object's contents through one path.",
   trap:"Forgetting const on a getter, then being unable to call it on a const reference.",
   sims:["constjudge"], probs:["bank"]},
  {t:"Structs and compound objects", c:"§10 Structs, p.47; §10.1 Compound Objects and const, p.52",
   what:"A struct groups members. Initialize with { }. Access with . or through a pointer with ->.",
   deep:"Members are laid out inside the struct's memory in declaration order. Copying a struct copies every member; a const struct makes every member const.",
   java:"A struct with public fields is like a Java class with only public fields — but it is a value, not a reference.",
   trap:"Passing large structs by value by accident; prefer const &.",
   sims:["stack"], probs:[]},
  {t:"ADTs in C style and representation invariants", c:"§11 Abstract Data Types in C, p.54; §11.1 Representation Invariants, p.58; §11.2 Plain Old Data, p.59; §11.3 Abstraction Layers, p.60; §11.4 Testing an ADT, p.60",
   what:"A struct plus a set of functions taking a pointer to it (Matrix_init(Matrix*,...)). Users promise to touch the struct only through those functions.",
   deep:"The representation invariant is the condition on member values that makes an object valid (e.g. data.size() == width*height). Every function may assume it on entry and must restore it on exit. Layers: Image is built on Matrix, Matrix on vector.",
   java:"Like a Java class whose methods were written as static functions taking the object as the first parameter — which is exactly what this-> does under the hood.",
   trap:"Tests that read struct members directly: they break when the representation changes. Test through the interface.",
   sims:["seam"], probs:["matrix-adt","min-in-row"]},
  {t:"Command-line arguments", c:"§12 Command-Line Arguments, p.64",
   what:"int main(int argc, char *argv[]): argv[0] is the program name, argv[1..] are C-strings.",
   deep:"argv is an array of pointers to char arrays. Convert with std::stoi / std::string(argv[i]). Check argc before touching argv.",
   java:"Like String[] args, except argv[0] is the program and the strings are raw C-strings.",
   trap:"Reading argv[2] when argc is 2.",
   sims:[], probs:[]},
  {t:"Input/output and streams", c:"§13 Input and Output (I/O), p.66; §13.1 I/O Redirection; §13.3 File I/O, p.68; §14 More on Streams, p.72; §14.1 String Streams, p.73",
   what:"cin >> x reads whitespace-separated tokens; getline reads a line. ifstream opens files; istringstream reads from a string.",
   deep:"A stream has state flags. while (in >> x) loops until a read fails (end of file or bad input). Check is_open() after opening a file. Redirection (< file, > file) is done by the shell, not your program.",
   java:"Like Scanner, but failure is signalled by stream state, not exceptions.",
   trap:"while (!in.eof()) processes the last value twice. Use while (in >> x).",
   sims:[], probs:["word-freq"]},
  {t:"Classes: members, access, constructors", c:"§15 Abstract Data Types in C++, p.75; §15.1 Implicit this->; §15.2 Member Accessibility, p.79; §15.3 Constructors, p.80; §15.4 Default Initialization and Default Constructors, p.82",
   what:"A class bundles data and member functions; private members are hidden. Constructors establish the invariant.",
   deep:"Member functions receive a hidden this pointer. The member-initializer list initializes members before the body runs; members are initialized in declaration order. If you write any constructor, the implicit default constructor disappears.",
   java:"Default access is private for class, public for struct. No garbage collector: lifetime is decided by scope or by delete.",
   trap:"Assigning in the constructor body instead of the initializer list; relying on list order.",
   sims:["order"], probs:["fraction","bank"]},
  {t:"Information hiding and member-initialization order", c:"§15.6 Information Hiding, p.86; §15.7 Testing a C++ ADT; §15.8 Member-Initialization Order, p.87; §15.9 Delegating Constructors, p.88",
   what:"Hide the representation so it can change. Delegating constructors reuse another constructor.",
   deep:"Users can only depend on what they can see; private members make that rule compiler-enforced instead of a promise.",
   java:"Same private/public idea; C++ also lets you split the interface (.hpp) from bodies (.cpp).",
   trap:"-Wreorder warnings: fix the declaration order, don't ignore them.",
   sims:["order"], probs:[]},
  {t:"Inheritance", c:"§16 Derived Classes and Inheritance, p.89; §16.1 Ordering of Constructors and Destructors, p.93; §16.2 Name Lookup and Hiding, p.95",
   what:"class Duck : public Bird. The derived object contains a base sub-object.",
   deep:"Construction runs base, then members, then the body; destruction is the reverse. A derived function with the same name hides every base overload of that name.",
   java:"extends without virtual-by-default: in C++ a method is only dynamically dispatched if declared virtual.",
   trap:"Forgetting public in the base list (default for class is private inheritance).",
   sims:["order","dispatch"], probs:["shapes"]},
  {t:"Polymorphism: static vs dynamic binding", c:"§17 Polymorphism, p.98; §17.1 Function Overloading; §17.2 Subtype Polymorphism, p.99; §17.3 Static and Dynamic Binding, p.101; §17.4 dynamic_cast, p.102; §17.5 Member Lookup Revisited, p.103; §17.6 The override Keyword, p.105; §17.7 Abstract Classes and Interfaces, p.106",
   what:"Through a Base* or Base&, a virtual function call runs the version for the object's dynamic type. Non-virtual calls use the static (declared) type.",
   deep:"Lookup happens in the static type at compile time; only then does 'virtual' decide whether the final choice waits until run time. Passing by value slices off the derived part. Pure virtual (= 0) makes a class abstract.",
   java:"Java methods are virtual by default. In C++ you must opt in, and you must use a pointer or reference.",
   trap:"vector<Bird> holding Ducks: every element is sliced. Use vector<Bird*>.",
   sims:["dispatch"], probs:["shapes","factory"]}
  ]},
{ id:"ph3", n:"3", t:"Containers, dynamic memory and iterators", weeks:"Weeks 6–11 · Lectures 11–12 onward · Projects 4 and 5",
  goal:"Own heap memory correctly: every new matched by exactly one delete, copies that are deep, and iterators you can build yourself.",
  concepts:[
  {t:"Arrays and pointer arithmetic", c:"§18 Arrays, p.109; §18.1 Arrays and Pointers, p.112; §18.2 Pointer Arithmetic, p.113; §18.3 Array Indexing, p.114; §18.4 More on Array Decay, p.116; §18.5 The End of an Array; §18.6 Array Traversal; §18.7 Arrays and const, p.118",
   what:"A fixed-size block of contiguous elements. arr[i] is defined as *(arr + i).",
   deep:"An array name decays to a pointer to its first element in most expressions. p + 1 advances by sizeof(*p) bytes. A pointer one past the end is valid to form and compare, never to dereference. Arrays cannot be assigned or returned.",
   java:"Java arrays are heap objects that know their length and check bounds. A C++ array is raw memory with no length attached.",
   trap:"sizeof(arr) inside a function gives the pointer size.",
   sims:["pointers"], probs:["reverse-ptrs","rotate","kadane","merge-arrays"]},
  {t:"C-style strings and std::string", c:"§19 Strings, p.120; §19.1 C-Style Strings; String Traversal and Functions; §19.2 C++ Strings, p.125",
   what:"A C-string is a char array ending in '\\0'. std::string manages its own memory.",
   deep:"Every C-string function walks until the terminator; forget it and the walk runs into neighbouring memory. String literals are const char arrays.",
   java:"Java Strings are immutable objects; std::string is mutable and copied by value.",
   trap:"char buf[5] = \"hello\"; — no room for the terminator.",
   sims:["pointers"], probs:["cstr-basics","cstr-palindrome","cstr-words"]},
  {t:"Array-based containers", c:"§20 Array-based Data Structures, p.126; §20.4 static Data Members, p.128; §20.6 size_t, p.129; §20.7 Implementation, p.130",
   what:"A set or list implemented over a fixed array plus a count of used elements.",
   deep:"The invariant ties the elements in [0, size) to the abstract value; slots past size are garbage. static const members hold capacity shared by all objects.",
   java:"Like writing ArrayList yourself with a fixed backing array.",
   trap:"Reading elements past size.",
   sims:["complexity"], probs:[]},
  {t:"Time complexity and sorted structures", c:"§21 Time Complexity, p.133; §22 Sorted Data Structures, p.135",
   what:"Big-O counts how work grows with n. Sorted arrays allow binary search, O(log n), at the cost of O(n) insertion.",
   deep:"Choosing a representation is choosing which operations are cheap. Unsorted set: O(1) insert, O(n) contains. Sorted set: O(n) insert, O(log n) contains.",
   java:"Same analysis; C++ makes memory layout visible, so you see why contiguous data is fast.",
   trap:"Counting only the loop you can see, not the O(n) shifting inside insert.",
   sims:["complexity"], probs:["two-sum-map"]},
  {t:"Operator overloading and templates", c:"§23 Operator Overloading and Templates, p.138; §23.1 Operator Overloading; §23.2 Templates, p.140; Compiling Templates; Include Guards; §23.3 Static vs. Dynamic Polymorphism, p.148",
   what:"Define what +, ==, <<, [] mean for your types. Templates write code once for many types.",
   deep:"A template is a recipe: the compiler instantiates a separate function or class for each type used, at compile time. So template definitions must be in headers, and errors appear at the point of use. That is static polymorphism; virtual functions are dynamic polymorphism.",
   java:"Java generics erase to Object at run time and only take reference types. C++ templates generate real code per type, including for int.",
   trap:"Putting template member definitions in a .cpp file: undefined reference at link time.",
   sims:["build"], probs:["generic-max","stack-template","vec2"]},
  {t:"Containers and iterators", c:"§24 Containers and Iterators, p.152; §24.1 Range-Based For Loops; Iterating over a Map",
   what:"Iterators generalize pointers: *it, ++it, it != end. Range-for is built on begin() and end().",
   deep:"The same algorithm works on arrays (raw pointers), vectors and lists because they all provide these operations with the same meaning.",
   java:"Like Iterator<T>, but with operator syntax and a separate end sentinel instead of hasNext().",
   trap:"for (auto x : v) copies; use auto & to modify.",
   sims:["list"], probs:["generic-max"]},
  {t:"Storage duration and the heap", c:"§25 Memory Models and Dynamic Memory, p.155; §25.1 Static Local Variables; §25.2 Automatic Storage Duration, p.156; §25.3 Address Space, p.157; §25.4 The new and delete Operators, p.158; §25.5 Dynamic Arrays, p.159; §25.6 Lifetime of Class-Type Objects, p.161",
   what:"Static (whole program), automatic (until the block ends), dynamic (from new until delete).",
   deep:"new allocates on the heap and returns a pointer; the object lives until you delete it, regardless of scope. new T[n] must be released with delete[]. The pointer variable itself is usually automatic: lose it and the heap object is orphaned.",
   java:"Java's new is the only way to make objects, and the GC frees them. C++ frees nothing automatically on the heap.",
   trap:"Mixing delete and delete[].",
   sims:["heap"], probs:[]},
  {t:"Dynamic-memory errors", c:"§25.7 Dynamic-Memory Errors, p.163; §25.8 Uses for Dynamic Memory, p.165",
   what:"Leaks, double delete, use-after-free (dangling), deleting non-heap memory, delete vs delete[] mismatch.",
   deep:"None of these is guaranteed to crash. That is what makes them dangerous: the bug and the symptom can be thousands of lines apart. Sanitizers and valgrind find them.",
   java:"The garbage collector makes all of these impossible in Java.",
   trap:"Deleting through one alias, then using the other.",
   sims:["heap"], probs:["ll-nth"]},
  {t:"RAII and managing dynamic memory", c:"§26 Managing Dynamic Memory, p.166; §26.1 RAII, p.167; §26.2 Growable Set, p.168",
   what:"Tie a resource to an object: acquire in the constructor, release in the destructor.",
   deep:"Destructors run automatically and deterministically when an object's lifetime ends, including during exception unwinding. That makes the class, not the user, responsible for cleanup.",
   java:"Closest Java idea is try-with-resources; C++ makes it the default for every object.",
   trap:"A class that new's in the constructor but has no destructor.",
   sims:["big3","heap"], probs:["intvector"]},
  {t:"The Big Three", c:"§27 The Big Three, p.173; §27.1 Copy Constructor; §27.2 Assignment Operator, p.175; §27.3 Shallow and Deep Copies, p.176; §27.4 The Law of the Big Three, p.180; §27.5 Example: Calls to the Big Three; §27.6 Destructors and Polymorphism, p.182",
   what:"Copy constructor, copy-assignment operator, destructor. If a class needs one, it needs all three.",
   deep:"Implicit versions copy members one by one: a pointer member gets copied, not what it points to (shallow). Deep copy allocates new memory. Assignment must handle self-assignment and free the old resource. A base class used polymorphically needs a virtual destructor.",
   java:"Java has no copy constructors by default; assignment always copies references.",
   trap:"T b = a; calls the copy constructor, not operator=.",
   sims:["big3"], probs:["intvector","mystring","ptr-container"]},
  {t:"Linked lists", c:"§28 Linked Lists, p.186; §28.1 Traversing a Linked List, p.192; §28.2 Linked List Big Three, p.193; §28.3 Insertion and Removal at the End; §28.4 List Template",
   what:"Nodes on the heap, each pointing to the next (and prev, for doubly linked).",
   deep:"Insertion and removal at a known node are O(1) — no shifting — but there is no O(1) indexing. Every operation must keep first, last, size and each node's next/prev consistent.",
   java:"java.util.LinkedList, built by hand with raw pointers.",
   trap:"Deleting a node and then reading its next.",
   sims:["list"], probs:["ll-reverse","ll-merge","ll-cycle","ll-nth"]},
  {t:"Implementing iterators", c:"§29 Implementing Iterators, p.199; §29.1 Iterator Definition, p.201; The typename Keyword; §29.2 Friend Declarations, p.206; §29.3 Generic Iterator Functions, p.207; §29.4 Iterator Invalidation, p.209; §29.5 Type Deduction, p.210",
   what:"An Iterator class nested in List holds a Node*; it overloads *, ++, ==, !=.",
   deep:"friend lets List construct iterators through a private constructor. Erasing a node invalidates every iterator to it. typename tells the compiler that List<T>::Iterator names a type inside a template.",
   java:"Writing your own Iterator<T> for a custom collection.",
   trap:"Using an iterator after erase.",
   sims:["list","editor"], probs:["dll-erase"]}
  ]},
{ id:"ph4", n:"4", t:"Functional programming, recursion and trees", weeks:"Weeks 11–14 · Project 6",
  goal:"Pass behavior as values, think recursively about structure, and build a BST-backed map.",
  concepts:[
  {t:"Function pointers and functors", c:"§30 Function Objects, p.212; §30.1 Function-Pointer Types, p.215; §30.2 Function-Pointer Parameters, p.216; §30.3 Functors, p.217; §30.4 Comparators, p.220; §30.5 Iterating over a Sequence, p.222",
   what:"A function pointer stores which function to call. A functor is an object with operator(), so it can carry state.",
   deep:"Templates accept either: the compiler deduces the callable's type. A comparator must be a strict weak ordering (like <, never <=).",
   java:"Like passing a Comparator or a lambda. (C++ lambdas exist but are beyond these notes.)",
   trap:"A comparator that returns true for equal elements.",
   sims:[], probs:["functor-count","comparator"]},
  {t:"Recursion, tail recursion, kinds of recursion", c:"§32 Recursion, p.226; §32.1 Tail Recursion, p.230; §32.2 Kinds of Recursion, p.232; §32.3 Iteration vs. Recursion, p.233",
   what:"Base case + recursive case that makes progress. Linear, tail and tree recursion.",
   deep:"Each call has its own frame: depth costs stack space. Tail recursion leaves nothing to do after the call, so a compiler can reuse the frame. Tree recursion branches and can be exponential.",
   java:"Same model; deep recursion overflows the stack in both.",
   trap:"Missing or unreachable base case.",
   sims:["recursion"], probs:["tail-fact","subsets","hanoi","change"]},
  {t:"Structural recursion on lists and trees", c:"§33 Structural Recursion, p.234; §33.1 Recursive Lists; §33.2 Trees, p.236; Tree Traversals",
   what:"A tree is empty, or a datum with left and right trees. Functions follow the same shape.",
   deep:"Pre-, in- and post-order differ only in when the datum is visited. Post-order is how you destroy a tree; pre-order is how you copy one.",
   java:"Same algorithms; here you also manage the nodes' memory.",
   trap:"Dereferencing a null subtree instead of handling the empty case first.",
   sims:["bst","recursion"], probs:["tree-basics","bst-inorder"]},
  {t:"Binary search trees", c:"§34 Binary Search Trees (BSTs), p.241; §34.1 The BinarySearchTree Interface, p.243; §34.2 BST-Based Set, p.245",
   what:"Left subtree < node < right subtree. find and insert follow one path: O(height).",
   deep:"Height is log n if balanced but n if you insert sorted data. In-order traversal gives sorted order. Public member functions call private static recursive helpers that take Node*.",
   java:"TreeMap / TreeSet are balanced BSTs; yours is not balanced.",
   trap:"Checking the invariant against children only.",
   sims:["bst"], probs:["bst-valid","bst-mgt","lca"]},
  {t:"Maps and pairs", c:"§35 Maps and Pairs, p.247",
   what:"std::map<K,V> is a sorted collection of std::pair<const K, V>.",
   deep:"Built on a BST ordered by key. operator[] inserts a default value for a missing key; find() does not.",
   java:"TreeMap<K,V>.",
   trap:"Using m[k] just to test membership, which inserts k.",
   sims:["classifier","bst"], probs:["word-freq","two-sum-map"]},
  {t:"Containers of pointers", c:"§39 Containers of Pointers, p.297; §39.1 Sorting Containers of Pointers; §39.2 Containers of Polymorphic Objects, p.302",
   what:"vector<T*> holds addresses; it does not own or delete the objects.",
   deep:"Sorting a vector of pointers with < sorts by address. Supply a comparator that dereferences. Whoever owns the objects must delete them.",
   java:"Every Java List is a list of pointers already; here it is explicit.",
   trap:"Assuming the vector's destructor deletes the pointees.",
   sims:["heap"], probs:["ptr-container","shapes"]}
  ]},
{ id:"ph5", n:"5", t:"Errors, exceptions and exam readiness", weeks:"Weeks 14–16 · Final exam",
  goal:"Choose the right error strategy and explain undefined behavior precisely on the exam.",
  concepts:[
  {t:"Error-handling strategies", c:"§36 Error Handling and Exceptions, p.251; §36.1 Global Error Codes; §36.2 Object Error States, p.252; §36.3 Return Error Codes",
   what:"Global error codes (errno), object states (stream fail bits), return codes, exceptions.",
   deep:"Each trades off: codes are cheap but easy to ignore; exceptions cannot be ignored and separate error handling from the normal path.",
   java:"Java leans on exceptions everywhere; C++ code uses all four.",
   trap:"Ignoring a stream's fail state.",
   sims:["exceptions"], probs:[]},
  {t:"Exceptions and propagation", c:"§36.4 Exceptions, p.253; Exception Objects; Try/Catch Blocks; Exception Propagation; Exception Examples",
   what:"throw an object; the nearest enclosing matching catch handles it.",
   deep:"While searching for a handler, each frame is exited and its local objects destroyed in reverse order (stack unwinding). Catch by reference to avoid copying and slicing. Handlers are tried in order: put derived types first.",
   java:"Similar, but any type can be thrown, there is no finally (destructors do that job), and no checked exceptions.",
   trap:"catch (Base e) before catch (Derived &e): the second never runs.",
   sims:["exceptions"], probs:["exceptions"]},
  {t:"Error handling vs undefined behavior", c:"§36.5 Error Handling vs. Undefined Behavior, p.264",
   what:"If the spec says what happens on bad input, it is error handling. If REQUIRES forbids it, it is UB.",
   deep:"An exam answer of 'it crashes' for UB is wrong: the correct answer is 'undefined behavior; anything can happen'.",
   java:"Java specifies behavior for almost everything; C++ deliberately leaves much undefined for speed.",
   trap:"Testing for UB in unit tests.",
   sims:[], probs:[]},
  {t:"Impostor syndrome", c:"§31 Impostor Syndrome, p.224",
   what:"The notes devote a chapter to the feeling of not belonging — common in this course.",
   deep:"Treat confusion as the normal state while learning pointers and memory. Drawing memory diagrams is what closes the gap.",
   java:"",
   trap:"",
   sims:[], probs:[]}
  ]}
];

/* ---------- Beneath the syntax ---------- */
const DEEP = [
{t:"One program, three translators", c:"§5.2 The Compilation Process, p.20; Include Guards (§23.2)",
 body:"<p><b>Preprocessor:</b> handles every line starting with <code>#</code>. <code>#include</code> literally pastes the header's text in. Include guards stop the same header being pasted twice into one .cpp.</p><p><b>Compiler:</b> sees one translation unit (a .cpp after pasting) at a time and emits machine code plus a list of names it uses but did not define.</p><p><b>Linker:</b> stitches object files together, matching each used name to exactly one definition.</p><p>Knowing which stage produced an error tells you where to look. Try every case in the Build &amp; Link simulator.</p>"},
{t:"Where objects live", c:"§25.3 Address Space, p.157; §25 Memory Models and Dynamic Memory, p.155",
 body:"<p>A running program's address space has regions: <b>code</b> (machine instructions), <b>static</b> (globals and static locals, alive for the whole run), the <b>heap</b> (objects from <code>new</code>), and the <b>stack</b> (one frame per active call).</p><p>The question to ask about every object is: <i>what storage duration does it have, and what ends its lifetime?</i> Most memory bugs are an object being used outside its lifetime.</p>"},
{t:"Values, not references", c:"§37.4 Value Semantics, p.271; §8.2 Function Calls and the Call Stack, p.37",
 body:"<p>Coming from Java, the biggest shift is that a C++ variable of class type <i>is</i> the object. <code>Point b = a;</code> builds a second Point. Passing to a function copies, unless the parameter is a reference. Returning copies (often optimized away).</p><p>Use <code>const T&amp;</code> parameters for anything bigger than a few words that you only read, and <code>T&amp;</code> when the function must change the caller's object.</p>"},
{t:"Undefined behavior is a contract, not a crash", c:"§8.1 Pointer Errors, p.34; §36.5 Error Handling vs. Undefined Behavior, p.264",
 body:"<p>The standard defines what correct programs do. For a short list of things (out-of-bounds access, dereferencing null or dangling pointers, double delete, reading uninitialized values, signed overflow) it says nothing at all. The compiler may assume they never happen and optimize on that assumption.</p><p>Practical rule: if your reasoning about a program ever needs to say 'it reads whatever is there', the program is already wrong.</p>"},
{t:"How a virtual call finds its function", c:"Beyond the notes — standard implementation detail; behavior: §17.3 Static and Dynamic Binding, p.101",
 body:"<p>The language only says a virtual call uses the dynamic type. Compilers implement it with a hidden pointer (often called the vptr) in each object of a polymorphic class, pointing to a per-class table of function addresses (the vtable). A virtual call loads the vptr, indexes the table and jumps. A non-virtual call is a direct jump chosen at compile time.</p><p>Costs: one pointer per object and an indirect jump per call; the compiler usually cannot inline it. That is why C++ makes virtual opt-in.</p>"},
{t:"Templates generate code", c:"§23.2 Templates, p.140; Compiling Templates; §23.3 Static vs. Dynamic Polymorphism, p.148",
 body:"<p>A template is not code yet. When you use <code>List&lt;int&gt;</code> the compiler writes a List for int, type-checks it, and compiles it. Each type gets its own copy, fully optimized for that type.</p><p>Consequences: definitions go in headers; errors show up where you instantiate; and there is no run-time cost to the genericity — the opposite trade-off from virtual functions.</p>"},
{t:"Deterministic destruction (RAII)", c:"§26.1 RAII, p.167; §27 The Big Three, p.173; §36.4 Exceptions, p.253",
 body:"<p>Every object's destructor runs at a predictable moment: end of scope for locals, <code>delete</code> for heap objects, the owner's destructor for members. Classes like <code>std::vector</code> and <code>std::string</code> free their heap buffers in their destructors, so using them by value never leaks.</p><p>Write your own classes the same way and you rarely type <code>delete</code> outside a destructor.</p>"},
{t:"Iterators are a contract, pointers are one implementation", c:"§24 Containers and Iterators, p.152; §29 Implementing Iterators, p.199",
 body:"<p>Algorithms ask only for operations: <code>*</code>, <code>++</code>, <code>!=</code>. A raw pointer satisfies them for arrays; a class holding a Node* satisfies them for lists. That shared contract is why one template algorithm works on every container — and why invalidation rules (which iterators survive an insert or erase) are part of each container's interface.</p>"},
{t:"After 280: what modern C++ adds", c:"Beyond the notes — optional, after the course",
 body:"<p>Production C++ (including quant and trading systems) leans on features these notes do not cover: <code>std::unique_ptr</code> and <code>std::shared_ptr</code> (RAII ownership so you almost never write delete), move semantics (transfer a buffer instead of copying it), lambdas (inline functors), and the <code>&lt;algorithm&gt;</code> library. Learn them after you can do the Big Three by hand; each one automates something you will have built yourself in this course.</p>"}
];

const JAVA_TABLE = [
["Object variable","Reference to a heap object","The object itself (value)","§37.4 Value Semantics, p.271"],
["Passing an object","Copies the reference","Copies the object unless the parameter is & or const &","§8.2 Function-Call Process, p.37"],
["Dynamic dispatch","Default for every method","Only for virtual functions, only through * or &","§17.3 Static and Dynamic Binding, p.101"],
["Freeing memory","Garbage collector","delete / delete[], or a destructor (RAII)","§25.4 The new and delete Operators, p.158"],
["Array","Heap object with .length, bounds-checked","Contiguous memory, no length, no checks","§18 Arrays, p.109"],
["Generics","Type erasure, reference types only","Templates: code generated per type, any type","§23.2 Templates, p.140"],
["Null / bad access","NullPointerException","Undefined behavior","§8.1 Pointer Errors, p.34"],
["Interfaces","interface keyword","Abstract class with pure virtual functions","§17.7 Abstract Classes and Interfaces, p.106"],
["Cleanup","finally / try-with-resources","Destructors run automatically","§26.1 RAII, p.167"],
["Read-only","final freezes the variable","const can protect the object's contents","§9 The const Keyword, p.43"]
];

/* ---------- Projects: names, order, concepts and weights from Lecture 1, slides 7 and 15. Step details follow recent published specs — verify with your term's spec. ---------- */
const PROJECTS = [
{id:"p1", t:"Project 1 · Calculate Statistics", weight:"4%", sim:"stats", concepts:"Procedural abstraction · individual work",
 cites:"Lecture 3, slides 7-15 (P1 file structure, Makefile); notes §5 Procedural Abstraction, p.18; §6 Testing, p.24",
 steps:[
 ["Set up","Get the starter files building with make and the provided Makefile (-Wall -Werror -pedantic -g --std=c++17). Run make test before writing anything."],
 ["Read every RME","For each function in stats.hpp write down its REQUIRES clause plus one simple and one edge test, before coding it."],
 ["Write tests first","In stats_tests.cpp, test each statistic with hand-computed answers. Include size-1 vectors and ties. Never write a test that breaks REQUIRES."],
 ["Implement stats.cpp","Easy functions first (count, sum, mean). Sort a copy for median and percentiles. Use the formulas exactly as specified."],
 ["Driver","two_sample.cpp reads its command-line arguments (e.g. cats.csv food 1 2 weight), extracts the columns with library.cpp, and prints the results. Never compile two main() functions together."],
 ["Verify","make test runs the public tests and diffs your output against cats.out.correct. Submit early: 3 submissions a day, best one counts, due 8pm."]],
 pitfalls:["Integer division in mean: accumulate in a double.","Sample standard deviation divides by n − 1.","Percentile off-by-one: most specs use a 1-indexed rank.","Mode ties: return the smaller value.","Comparing doubles with ==: check closeness instead (Lecture 4)."],
 probs:["mode","median","two-sum"]},
{id:"p2", t:"Project 2 · Image Processing", weight:"8%", sim:"seam", concepts:"Memory and pointers · data abstraction (C-style ADTs)",
 cites:"Lecture 6, slides 26-44 (C-style ADTs, Matrix/Image layers, testing ADTs); Lecture 7 (streams); notes §11, p.54",
 steps:[
 ["Matrix ADT","Matrix_init, Matrix_at (const and non-const overloads), row/column helpers, fill, fill_border, max, min-in-row helpers. Index = row * width + column."],
 ["Matrix tests","Test non-square matrices and 1×1. Test only through the interface: never read mat.data directly (Lecture 6, slide 44)."],
 ["Image ADT","Image holds three Matrix channels. Image_init from an istream (PPM), Image_print to an ostream, get/set pixel. Test with istringstream/ostringstream."],
 ["rotate_left / rotate_right","Let you reuse the vertical-seam code for horizontal seams."],
 ["Energy, cost, seam","Energy = squared difference of N/S neighbours + squared difference of W/E; border = max interior energy. Cost row 0 = energy; later cells add the min of up to 3 cells above. Trace the seam from the bottom-row minimum upward."],
 ["Remove and repeat","Copy every pixel except the seam into a narrower image. Seam-carve width, then height via rotation."],
 ["Driver","Check argc before touching argv; parse sizes with stoi; check that files opened."]],
 pitfalls:["Ties: leftmost column wins (use strict <).","Edge columns have only 2 parents in the cost matrix.","Initialize every Matrix before writing into it.","Pass Matrix* / const Matrix*, never a large struct by value."],
 probs:["matrix-adt","min-in-row","swap-three-ways"]},
{id:"p3", t:"Project 3 · Euchre", weight:"8% (+0.5% early checkpoint)", sim:"euchre", concepts:"Classes, ADTs · inheritance and polymorphism · object-oriented programming",
 cites:"Lectures 8-10 (classes, operator overloading, inheritance, polymorphism, factories); notes §15-17, p.75-106",
 steps:[
 ["Card","Rank and Suit, getters, face/ace and bower checks, get_suit(trump). Then operator<, ==, <<, >> and the two Card_less overloads."],
 ["Card tests","Test bowers carefully: the left bower is a trump card of a different printed suit."],
 ["Pack","24 cards in a fixed order, deal_one, reset, shuffle as specified."],
 ["Player interface","Abstract class Player with pure virtual make_trump, add_and_discard, lead_card, play_card, and a Player_factory returning Simple or Human players."],
 ["SimplePlayer strategy","Round 1: order up with 2+ trump face cards. Round 2: name the same-colour suit with 1+ face card of it; screw the dealer. Lead highest non-trump (else highest trump); follow suit high, else play lowest."],
 ["Game driver","Shuffle, deal 3-2-3-2, make trump, play 5 tricks, score (march = 2, euchred = 2 for defenders), print exactly."],
 ["Clean up","delete every Player the factory made."]],
 pitfalls:["Comparing cards with operator< when trump matters: use Card_less with trump (and led suit).","The left bower's suit is trump when following suit.","Missing const on getters stops them working on const Cards.","Output format: match spaces and line endings exactly."],
 probs:["factory","shapes","comparator"]},
{id:"p4", t:"Project 4 · Piazza Post Classifier", weight:"4%", sim:"classifier", concepts:"Containers and iterators · open-ended design",
 cites:"Lecture 1, slide 7; Lecture 12, slide 4 (unique words with a set); notes §24 Containers and Iterators, p.152; §35 Maps and Pairs, p.247",
 steps:[
 ["Read the CSV","Read training posts (tag, content) with the provided csvstream."],
 ["Unique words","Split content into a set of unique words. Lecture 12 shows the provided function: insert each word into a std::set."],
 ["Design your classifier","Open-ended: a class that stores counts in std::map — posts, posts per label, posts per word, posts per (label, word)."],
 ["Train","One pass over the training posts updates every count."],
 ["Predict","For each label: ln P(label) + Σ ln P(word | label) over the post's unique words; highest wins, alphabetical tie-break."],
 ["Report","Print the exact format, including accuracy. Test with small CSVs whose log-probabilities you can work out by hand."]],
 pitfalls:["Use unique words per post (a set), not word counts.","Unseen-word fallbacks: seen elsewhere → ln(posts with w / total); never seen → ln(1 / total).","map::operator[] inserts missing keys — use find() for lookups.","Map iteration order is key order: that is the tie-break."],
 probs:["word-freq","two-sum-map","functor-count"]},
{id:"p5", t:"Project 5 · Text Editor", weight:"8%", sim:"editor", concepts:"Linked data structures · dynamic resource management",
 cites:"Lecture 1, slide 7; notes §25-29 (dynamic memory, Big Three, linked lists, iterators), p.155-210",
 steps:[
 ["List<T> core","Doubly linked list with first, last, size: empty, size, front, back, push/pop front/back, clear."],
 ["Big Three","copy_all and clear helpers; copy constructor, assignment (self-assignment check), destructor."],
 ["Iterator","Nested class holding Node*: *, ++, --, ==, !=; begin and end. friend List so it can build iterators."],
 ["insert / erase","insert before the iterator; erase returns the next iterator. Fix both neighbours and first/last."],
 ["List tests","Single-element lists, erasing at both ends, copies independent of originals."],
 ["TextBuffer","A List<char> plus a cursor iterator, row, column and index. forward/backward, insert, remove, move to row start/end, up/down."],
 ["Run the editor","The provided terminal UI drives your TextBuffer."]],
 pitfalls:["The cursor may sit at end() (past the last char).","Moving backward over '\\n' must recompute the column by scanning back.","Update last when erasing the tail.","Never use an iterator after erasing its node."],
 probs:["dll-erase","ll-reverse","intvector"]},
{id:"p6", t:"Project 6 · Map Data Structure", weight:"4%", sim:"bst", concepts:"Recursion · binary search trees",
 cites:"Lecture 1, slide 7; notes §32-35 (recursion, trees, BSTs, maps), p.226-250",
 steps:[
 ["BST helpers","Each public member calls a static recursive *_impl taking Node*: empty, size, height, copy_nodes, destroy_nodes, find, insert, min/max element, check_sorting_invariant, traversals, min_greater_than."],
 ["BST tests","Degenerate trees (sorted inserts), a single node, a custom comparator such as greater<int>."],
 ["Map","Map<K, V, Comp> wraps a BST of pair<K, V> with a comparator that compares keys only. find, insert, operator[]."],
 ["Map tests","Test insert, find and operator[] with keys inserted in sorted, reverse and mixed order."]],
 pitfalls:["Check the invariant against all ancestors, not just children.","Destroy in post-order; copy in pre-order.","Comparator must be strict.","operator[] inserts a default value for a missing key."],
 probs:["bst-valid","bst-mgt","tree-basics","bst-inorder"]}
];

/* ---------- 16-week plan ---------- */
const WEEKS = [
["1","Lectures 1–2 · C++ fundamentals, functions, types, control","Ph 0–1","Set up; start P1"],
["2","Lectures 3–4 · Procedural abstraction, testing, machine model, pointers","Ph 1","P1 tests + stats.cpp"],
["3","Lectures 5–6 · Call stack, const, structs, C-style ADTs","Ph 1–2","Finish P1; P2 Matrix"],
["4","Lectures 7–8 · Streams and I/O, C++ classes","Ph 2","P2 Image + processing"],
["5","Lectures 9–10 · Operator overloading, inheritance, polymorphism","Ph 2","Finish P2; P3 Card"],
["6","Lectures 11–12 · Arrays, pointer arithmetic, array-based containers, Big-O","Ph 3","P3 checkpoint; Pack + Player"],
["7","Templates, containers and iterators · midterm review","Ph 3","Finish P3"],
["8","Dynamic memory, RAII","Ph 3","P4 classifier design"],
["9","The Big Three","Ph 3","Finish P4"],
["10","Linked lists","Ph 3","P5 List core + Big Three"],
["11","Implementing iterators, invalidation; functors","Ph 3–4","P5 Iterator + TextBuffer"],
["12","Recursion, tail recursion, structural recursion","Ph 4","Finish P5"],
["13","BSTs, maps, containers of pointers","Ph 4","P6 BST"],
["14","Exceptions and error handling","Ph 5","P6 Map; finish P6"],
["15","Mixed practice: every lecture test, every Hard problem","Review","—"],
["16","Final exam","Review","—"]
];

const HERO_SVG=`<svg viewBox="0 0 520 380" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Memory map: a stack frame holding a pointer to a heap block">
<defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L10 5L0 10z" fill="#ff5c8a"/></marker>
<linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1240e0"/><stop offset="1" stop-color="#0b2a9e"/></linearGradient></defs>
<rect x="0" y="0" width="520" height="380" rx="14" fill="var(--zone)" stroke="var(--line)"/>
<rect x="0" y="0" width="520" height="34" rx="14" fill="url(#g1)"/><rect x="0" y="20" width="520" height="14" fill="#0b2a9e"/>
<text x="18" y="23" fill="#fff" font-family="ui-monospace,Menlo,monospace" font-size="13">FIG. 1 — ADDRESS SPACE OF A RUNNING C++ PROGRAM</text>
<text x="30" y="62" class="hs-l">Stack · grows down</text>
<g font-family="ui-monospace,Menlo,monospace">
<rect x="30" y="72" width="210" height="122" rx="8" fill="var(--bg)" stroke="#1240e0" stroke-width="2"/>
<text x="44" y="94" class="hs-v" font-weight="700">main</text>
<rect x="44" y="104" width="182" height="34" rx="5" fill="var(--zone)"/><text x="54" y="126" class="hs-v">int x</text><text x="214" y="126" class="hs-v" text-anchor="end">3</text>
<rect x="44" y="146" width="182" height="34" rx="5" fill="var(--zone)"/><text x="54" y="168" class="hs-v">int *p</text><text x="214" y="168" class="hs-v" text-anchor="end">0x5010</text>
<rect x="30" y="204" width="210" height="80" rx="8" fill="var(--bg)" stroke="var(--line)"/>
<text x="44" y="226" class="hs-v" font-weight="700">fact(2)</text>
<rect x="44" y="236" width="182" height="34" rx="5" fill="var(--zone)"/><text x="54" y="258" class="hs-v">int n</text><text x="214" y="258" class="hs-v" text-anchor="end">2</text>
<text x="30" y="312" class="hs-l">↓ next call's frame goes here</text>
<text x="300" y="62" class="hs-l">Heap · new / delete</text>
<rect x="300" y="120" width="190" height="70" rx="8" fill="var(--bg)" stroke="#1240e0" stroke-width="2"/>
<text x="314" y="142" class="hs-l">0x5010 · int[3]</text>
<g><rect x="314" y="150" width="50" height="30" rx="4" fill="#1240e0"/><text x="339" y="171" fill="#fff" text-anchor="middle" font-size="15">7</text>
<rect x="370" y="150" width="50" height="30" rx="4" fill="#1240e0"/><text x="395" y="171" fill="#fff" text-anchor="middle" font-size="15">8</text>
<rect x="426" y="150" width="50" height="30" rx="4" fill="#1240e0"/><text x="451" y="171" fill="#fff" text-anchor="middle" font-size="15">9</text></g>
<rect x="300" y="212" width="190" height="52" rx="8" fill="var(--bg)" stroke="#ff5c8a" stroke-width="2" stroke-dasharray="6 4"/>
<text x="314" y="234" class="hs-l">0x5040 · int</text><text x="314" y="254" class="hs-v">leaked</text>
<text x="300" y="312" class="hs-l">Static · globals, static locals</text>
<rect x="300" y="322" width="190" height="34" rx="6" fill="var(--bg)" stroke="var(--line)"/><text x="314" y="344" class="hs-v">static int n = 3</text>
</g>
<path d="M228 163 C 270 163, 270 165, 310 165" fill="none" stroke="#ff5c8a" stroke-width="3" marker-end="url(#ar)"/>
</svg>
`;
const store = SYNC;
/* ================= C++: cpp.py compiles and runs it with this Mac's clang++ ================= */
const CPP = (() => {
  const subs = new Set();
  let st = { state: 'loading' };
  fetch('api/compiler').then(r => r.json()).then(s => ({ state: s.ok ? 'ready' : 'error', ...s }), () => ({ state: 'error', msg: 'The study hub isn\u2019t running. Start it again and reload this page.' }))
    .then(s => { st = s; subs.forEach(f => f(st)); });
  /* Resolves to the verdict from cpp.py. onOut gets the output so far, for an ungraded run. */
  async function run({ code, test, stdin }, onRunning, onOut) {
    const r = await fetch('api/run', { method: 'POST', headers: HEADERS, body: JSON.stringify({ code, test, stdin }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '', out = '', done = null;
    for (;;) {
      const x = await reader.read(); if (x.done) break;
      buf += dec.decode(x.value, { stream: true });
      const rows = buf.split('\n'); buf = rows.pop();
      for (const row of rows.map(l => JSON.parse(l))) {
        if (row.error) throw new Error(row.error);
        if (row.compiled) onRunning();
        if (row.out) { out += row.out; onOut(out); }
        if (row.done) done = row.done;
      }
    }
    if (!done) throw new Error('The study hub stopped before the run finished.');
    return done;
  }
  return { run, on(f) { subs.add(f); f(st); return () => subs.delete(f); } };
})();

/* ================= Code editor: textarea + line gutter + symbol keys ================= */
function makeEditor(root, { value = '', onChange, onRun, label = 'Code editor' } = {}) {
  root.classList.add('ed2');
  root.innerHTML = `<div class="ed-keys" role="toolbar" aria-label="Insert symbol">${['Tab', '{', '}', '(', ')', '[', ']', ';', '<', '>', '&', '*', '"', "'", '=', '!', ':', '\\'].map(k => `<button type="button" data-ins="${esc(k)}" tabindex="-1">${esc(k)}</button>`).join('')}</div><div class="ed-box"><pre class="ed-gut" aria-hidden="true"></pre><textarea spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="${esc(label)}"></textarea></div>`;
  const ta = root.querySelector('textarea'), gut = root.querySelector('.ed-gut');
  let marks = new Map();
  ta.value = value;
  const lines = () => { const n = ta.value.split('\n').length; let s = ''; for (let i = 1; i <= n; i++) s += (marks.has(i) ? `<b class="${marks.get(i)}">${i}</b>` : i) + '\n'; gut.innerHTML = s; };
  const size = () => { ta.style.height = 'auto'; ta.style.height = Math.max(220, Math.min(ta.scrollHeight + 4, 900)) + 'px'; };
  const changed = () => { lines(); size(); onChange && onChange(ta.value); };
  const ins = (text) => { ta.focus(); if (!document.execCommand || !document.execCommand('insertText', false, text)) { ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end'); changed(); } };
  ta.addEventListener('input', changed);
  ta.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); onRun && onRun(); return; }
    if (e.key === 'Tab') { e.preventDefault(); if (e.shiftKey) { const s = ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1; if (ta.value.substr(s, 2) === '  ') { ta.setSelectionRange(s, s + 2); ins(''); } } else ins('  '); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
      const s = ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1; const line = ta.value.slice(s, ta.selectionStart);
      const ind = (/^\s*/.exec(line) || [''])[0] + (/\{\s*$/.test(line) ? '  ' : '');
      e.preventDefault(); ins('\n' + ind); return;
    }
    if (e.key === '}') { const s = ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1; const before = ta.value.slice(s, ta.selectionStart); if (/^ {2,}$/.test(before)) { ta.setSelectionRange(ta.selectionStart - 2, ta.selectionStart); } }
  });
  root.querySelectorAll('[data-ins]').forEach(b => b.addEventListener('mousedown', e => e.preventDefault()));
  root.querySelectorAll('[data-ins]').forEach(b => b.onclick = () => ins(b.dataset.ins === 'Tab' ? '  ' : b.dataset.ins));
  changed();
  return {
    get: () => ta.value,
    set: (v) => { ta.value = v; changed(); },
    mark(m) { marks = m || new Map(); lines(); },
    goto(n) { const ls = ta.value.split('\n'); let p = 0; for (let i = 0; i < Math.min(n - 1, ls.length); i++) p += ls[i].length + 1; ta.focus(); ta.setSelectionRange(p, p + (ls[n - 1] || '').length); const lh = parseFloat(getComputedStyle(ta).lineHeight) || 22; ta.closest('.ed-box').scrollIntoView({ block: 'nearest' }); ta.scrollTop = Math.max(0, (n - 4) * lh); },
    focus: () => ta.focus()
  };
}

/* ================= Compiler status chip (shared) ================= */
function compilerStatus(el) {
  return CPP.on((s) => {
    el.className = 'cstat ' + s.state;
    el.textContent = s.state === 'loading' ? 'Looking for the C++ compiler…' : s.state === 'ready' ? `C++ compiler ready · ${s.name.replace(/ \(.*/, '')} · flags: ${s.flags}` : s.msg;
  });
}

/* ================= Workspace: editor + run + verdict (used by practice problems and lecture code tasks) ================= */
function makeWorkspace(root, { key, starter, test, graded = true, onResult, stdinBox = false, runLabel }) {
  const saved = store.get('code.' + key);
  root.innerHTML = `<div class="ws-ed"></div>${stdinBox ? '<label class="wide">Standard input (cin)<textarea class="ws-in" rows="3" spellcheck="false"></textarea></label>' : ''}
  <div class="row ws-bar"><button class="pri ws-run">${esc(runLabel || (graded ? 'Run tests' : 'Run'))}</button><button class="ws-reset">Reset to starter</button><button class="ws-copy">Copy code</button><span class="muted ws-kbd">Ctrl/⌘ + Enter runs</span></div>
  <div class="cstat"></div><div class="ws-res" aria-live="polite"></div>`;
  const resEl = root.querySelector('.ws-res'), runBtn = root.querySelector('.ws-run');
  const unsub = compilerStatus(root.querySelector('.cstat'));
  let busy = null, last = null;
  const ed = makeEditor(root.querySelector('.ws-ed'), { value: saved != null ? saved : starter, onChange: (v) => store.set('code.' + key, v === starter ? null : v), onRun: () => run() });
  if (stdinBox) { const si = root.querySelector('.ws-in'); si.value = store.get('stdin.' + key) || ''; si.oninput = () => store.set('stdin.' + key, si.value || null); }
  root.querySelector('.ws-reset').onclick = () => { resEl.innerHTML = '<div class="confirm">Replace your code with the starter? <button class="yes">Replace</button> <button class="no">Keep mine</button></div>'; resEl.querySelector('.yes').onclick = () => { ed.set(starter); store.set('code.' + key, null); resEl.innerHTML = ''; }; resEl.querySelector('.no').onclick = () => resEl.innerHTML = ''; };
  root.querySelector('.ws-copy').onclick = async (e) => { try { await navigator.clipboard.writeText(ed.get()); e.target.textContent = 'Copied'; } catch (x) { e.target.textContent = 'Select & copy manually'; } setTimeout(() => e.target.textContent = 'Copy code', 1500); };
  function run() { return busy || (busy = compileAndRun()); }
  async function compileAndRun() {
    runBtn.disabled = true;
    resEl.innerHTML = '<div class="verdict run">Compiling…</div>';
    const code = ed.get(), si = root.querySelector('.ws-in');
    let v;
    try {
      v = await CPP.run({ code, test: graded ? test : null, stdin: si ? si.value : '' },
        () => { resEl.innerHTML = '<div class="verdict run">Running…</div><pre class="cb live" hidden></pre>'; },
        o => { const p = resEl.querySelector('.live'); p.hidden = false; p.textContent = o; });
    } catch (x) {
      v = { verdict: 'Could not run', compiled: false, diag: x instanceof TypeError ? 'The study hub isn\u2019t running. Start it again, then try once more.' : String(x.message || x), checks: [], ok: false, pass: 0, total: 0 };
    }
    v.code = code;
    last = v; render(v); busy = null; runBtn.disabled = false; onResult && onResult(v); return v;
  }
  function render(v) {
    const marks = new Map();
    const userLines = ed.get().split('\n').length;
    const diag = (v.diag || '').replace(/\x1b\[[0-9;]*m/g, '');
    const items = [];
    diag.split('\n').forEach(l => { const m = /^(main\.cpp|tests\.cpp):(\d+):(\d+): (error|warning|note): (.*)$/.exec(l); if (m) items.push({ f: m[1], line: +m[2], col: +m[3], kind: m[4], msg: m[5] }); });
    items.forEach(d => { if (d.f === 'main.cpp' && d.line <= userLines && d.kind !== 'note') marks.set(d.line, d.kind); });
    if (v.spot && v.spot.file === 'main.cpp') marks.set(v.spot.line, 'error');
    ed.mark(marks);
    const cls = v.ok ? 'ok' : (v.verdict === 'Wrong answer' || v.verdict === 'Memory leak') ? 'warn' : 'bad';
    let h = `<div class="verdict ${cls}"><b>${esc(v.verdict)}</b>${v.total ? ` · ${v.pass} / ${v.total} checks passed` : ''}${v.ms ? `<span class="muted"> · compiled in ${(v.ms / 1000).toFixed(1)} s</span>` : ''}</div>`;
    if (v.verdict === 'Could not run') {
      h += `<p class="note bad">${esc(v.diag)}</p>`;
    } else if (!v.compiled) {
      h += items.length ? `<ul class="diags">${items.filter(d => d.kind !== 'note' || items.length < 8).map(d => `<li class="${d.kind}"><button class="link" data-goto="${d.f === 'main.cpp' && d.line <= userLines ? d.line : ''}">${d.f === 'main.cpp' ? 'your code' : 'tests'} line ${d.line}</button> <b>${d.kind}:</b> ${esc(d.msg)}</li>`).join('')}</ul>` : '';
      h += `<details${items.length ? '' : ' open'}><summary>Full compiler output</summary><pre class="cb err">${esc(diag || 'No output')}</pre></details>`;
    } else {
      if (!v.ok && v.verdict !== 'Wrong answer' && v.verdict !== 'Memory leak') h += `<p class="note bad">${v.spot ? `<button class="link" data-goto="${v.spot.file === 'main.cpp' ? v.spot.line : ''}">${v.spot.file === 'main.cpp' ? 'your code' : 'tests'} line ${v.spot.line}</button> ` : ''}${esc(v.mem || v.why)}</p>`;
      if (v.checks.length) h += `<ol class="checks">${v.checks.map(c => `<li class="${c.ok ? 'ok' : 'bad'}"><span>${c.ok ? '✓' : '✗'}</span> <code>${esc(c.expr)}</code> <span class="muted">test line ${c.line}</span></li>`).join('')}</ol>`;
      if (v.leak) h += `<p class="note warn">Memory leak: ${esc(v.leak)} Every new needs exactly one delete.</p>`;
      else if (v.heap && !v.mem) h += `<p class="fine">Heap: ${esc(v.heap)} All freed.</p>`;
      if (v.out) h += `<div class="lbl">Your program's output</div><pre class="cb">${esc(v.out)}</pre>`;
      if (v.stderr) h += `<div class="lbl">Standard error</div><pre class="cb err">${esc(v.stderr)}</pre>`;
      if (v.report) h += `<details><summary>Full sanitizer report</summary><pre class="cb err">${esc(v.report)}</pre></details>`;
      if (diag.trim()) h += `<details open><summary>Compiler warnings · the course flags (-Werror) would reject this program</summary><pre class="cb">${esc(diag)}</pre></details>`;
    }
    resEl.innerHTML = h;
    resEl.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => b.dataset.goto && ed.goto(+b.dataset.goto));
  }
  runBtn.onclick = () => run();
  return { run, get code() { return ed.get(); }, get last() { return last; }, destroy: unsub };
}

/* ================= helpers ================= */
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hex = n => '0x' + n.toString(16);
const SIMS = [];
function sim(o){ SIMS.push(o); }
function codeBlock(lines, hi){
  return '<ol class="code">' + lines.map((l,i)=>`<li class="${i+1===hi?'hi':''}"><code>${esc(l)||' '}</code></li>`).join('') + '</ol>';
}
function stepper(root, n, render){
  let i = 0;
  root.querySelector('[data-k=prev]').onclick = ()=>{ if(i>0){i--;render(i);} };
  root.querySelector('[data-k=next]').onclick = ()=>{ if(i<n()-1){i++;render(i);} };
  root.querySelector('[data-k=reset]').onclick = ()=>{ i=0; render(i); };
  render(0);
  return { set(v){ i=v; render(i);} , get(){return i;} };
}
const STEPBAR = '<div class="row"><button data-k="reset">Restart</button><button data-k="prev">◀ Back</button><button data-k="next" class="pri">Step ▶</button><span class="muted" data-k="count"></span></div>';

/* ================= 1. Call stack & references ================= */
const STACK_PROGS = {
 value_ref: { name:"By value vs by reference", code:[
  "void by_val(int a) {","  a = 99;","}","void by_ref(int &a) {","  a = 42;","}","int main() {","  int x = 1;","  by_val(x);","  by_ref(x);","  cout << x;","}"],
  steps:[
  [8,"call main; val main x 1","main's frame is pushed; x lives in it."],
  [9,"call by_val; val by_val a 1","by_val gets its own frame. a is a new int, initialized as a copy of x."],
  [2,"set by_val a 99","Only the copy changes."],
  [3,"ret","by_val's frame is popped and a is destroyed. x is still 1."],
  [10,"call by_ref; ref by_ref a main x","a is bound to x. No new int exists: a is another name for main's x."],
  [5,"set by_ref a 42","Writing through the reference writes x itself."],
  [6,"ret","The reference disappears with the frame; x keeps 42."],
  [11,"out 42","Prints 42."]]},
 pointers: { name:"Pointers and aliasing", code:[
  "int main() {","  int x = 3, y = 4;","  int *p = &x;","  int *q = p;","  *q = 10;","  q = &y;","  *q += *p;","}"],
  steps:[
  [2,"call main; val main x 3; val main y 4","Two ints, each at its own address."],
  [3,"ptr main p main x","p is an object too. Its value is x's address."],
  [4,"ptr main q main x","Copying a pointer copies the address. p and q now both point to x."],
  [5,"deref main q 10","*q is x, so x becomes 10. Nothing happens to q itself."],
  [6,"point main q main y","Assigning to q (no *) changes where q points."],
  [7,"deref main q 14","*q is y; *p is x (10). y = 4 + 10."],
  [8,"ret","End of main."]]},
 recursion: { name:"Recursion: fact(3)", code:[
  "int fact(int n) {","  if (n <= 1) return 1;","  return n * fact(n - 1);","}","int main() {","  int r = fact(3);","}"],
  steps:[
  [6,"call main; val main r ?","r is uninitialized until fact returns."],
  [1,"call fact(3); val fact(3) n 3","Each call gets its own frame and its own n."],
  [3,"call fact(2); val fact(2) n 2","fact(3) is paused mid-expression, waiting for fact(2)."],
  [3,"call fact(1); val fact(1) n 1","Three frames named fact are alive at once."],
  [2,"ret","Base case: returns 1 and its frame is popped."],
  [3,"ret","fact(2) resumes: 2 * 1 = 2, returns, popped."],
  [3,"ret","fact(3) resumes: 3 * 2 = 6."],
  [6,"set main r 6","r is initialized with 6."]]},
 dangling: { name:"Dangling pointer", code:[
  "int *make() {","  int local = 42;","  return &local;","}","int main() {","  int *p = make();","  cout << *p;   // ?","}"],
  steps:[
  [6,"call main; ptr main p null","p starts out before make() runs."],
  [2,"call make; val make local 42","local lives in make's frame."],
  [3,"ptr main p make local","make returns local's address and p stores it."],
  [4,"ret","make's frame is popped: local's lifetime is over. p still holds the old address."],
  [7,"ub Reading *p is undefined behavior: it may print 42, garbage, or crash.","The address is just a number. Nothing stops you using it; that is why this bug is silent."]]}
};
function runStack(prog, upto){
  const frames=[]; let out=''; let ub=''; let addr=0x7ffc0100;
  const find=(f,n)=>{ const fr=frames.find(x=>x.name===f); return fr&&fr.vars.find(v=>v.n===n); };
  const target=v=> v.kind==='ref'? find(v.tf,v.tn) : v;
  for(let s=0;s<=upto;s++){
    for(const a of prog.steps[s][1].split('; ')){
      const w=a.split(' ');
      if(w[0]==='call') frames.push({name:w[1],vars:[]});
      else if(w[0]==='val'){ frames.find(f=>f.name===w[1]).vars.push({n:w[2],v:w[3],kind:'val',addr:(addr-=4)}); }
      else if(w[0]==='ref'){ frames.find(f=>f.name===w[1]).vars.push({n:w[2],kind:'ref',tf:w[3],tn:w[4]}); }
      else if(w[0]==='ptr'){ const fr=frames.find(f=>f.name===w[1]); let v=fr.vars.find(x=>x.n===w[2]);
        if(!v){ v={n:w[2],kind:'ptr',addr:(addr-=8)}; fr.vars.push(v);} if(w[3]==='null'){v.tf=null;} else {v.tf=w[3];v.tn=w[4];} }
      else if(w[0]==='point'){ const v=find(w[1],w[2]); v.tf=w[3]; v.tn=w[4]; }
      else if(w[0]==='set'){ target(find(w[1],w[2])).v=w[3]; }
      else if(w[0]==='deref'){ const p=find(w[1],w[2]); find(p.tf,p.tn).v=w[3]; }
      else if(w[0]==='ret'){ const dead=frames.pop(); frames.forEach(f=>f.vars.forEach(v=>{ if(v.kind==='ptr'&&v.tf===dead.name) v.dead=true; })); }
      else if(w[0]==='out') out+=w.slice(1).join(' ');
      else if(w[0]==='ub') ub=w.slice(1).join(' ');
    }
  }
  return {frames,out,ub,find};
}
sim({id:"stack", t:"Call stack & references", group:"concept", cite:"§7 Machine Model I, p.26; §7.1 Pointers, p.30; §8.1 Pointer Errors, p.34; §8.2 Function Calls and the Call Stack, p.37; §32 Recursion, p.226",
 blurb:"Step through a program and watch frames push and pop, copies get made, references alias and pointers dangle.",
 mount(root){
  root.innerHTML = `<div class="row"><label>Program <select data-k="prog">${Object.entries(STACK_PROGS).map(([k,p])=>`<option value="${k}">${esc(p.name)}</option>`).join('')}</select></label></div>
  <div class="two"><div data-k="code"></div><div><div class="cstack" data-k="viz"></div><div class="out" data-k="out"></div></div></div>
  <p class="note" data-k="note"></p>${STEPBAR}`;
  const sel=root.querySelector('[data-k=prog]'); let st;
  const render=i=>{
    const p=STACK_PROGS[sel.value], s=p.steps[i], r=runStack(p,i);
    root.querySelector('[data-k=code]').innerHTML=codeBlock(p.code,s[0]);
    root.querySelector('[data-k=viz]').innerHTML = r.frames.length? r.frames.slice().reverse().map((f,k)=>`<div class="frame ${k===0?'top':''}"><div class="fname">${esc(f.name)}${k===0?' <span class="tag">top</span>':''}</div>${f.vars.map(v=>{
      if(v.kind==='ref'){ const t=r.find(v.tf,v.tn); return `<div class="var ref"><span class="vn">${esc(v.n)}</span><span class="vv">${esc(t?t.v:'?')}</span><span class="va">alias of ${esc(v.tf)}.${esc(v.tn)} · no storage of its own</span></div>`; }
      if(v.kind==='ptr'){ const t=v.tf&&r.find(v.tf,v.tn); return `<div class="var ptr ${v.dead?'bad':''}"><span class="vn">${esc(v.n)}</span><span class="vv">${v.tf? (v.dead?'→ dead '+esc(v.tf)+'.'+esc(v.tn): hex(t.addr)) : 'nullptr'}</span><span class="va">${hex(v.addr)} · ${v.tf? (v.dead?'dangling!':'points to '+esc(v.tf)+'.'+esc(v.tn)):'points nowhere'}</span></div>`; }
      return `<div class="var"><span class="vn">${esc(v.n)}</span><span class="vv">${esc(v.v)}</span><span class="va">${hex(v.addr)}</span></div>`;}).join('')||'<div class="muted">no locals yet</div>'}</div>`).join('') : '<div class="muted">Stack is empty</div>';
    root.querySelector('[data-k=out]').innerHTML = (r.out?`stdout: <b>${esc(r.out)}</b>`:'stdout: (nothing yet)') + (r.ub?`<div class="bad">${esc(r.ub)}</div>`:'');
    root.querySelector('[data-k=note]').textContent=s[2];
    root.querySelector('[data-k=count]').textContent=`step ${i+1} of ${p.steps.length}`;
  };
  st=stepper(root,()=>STACK_PROGS[sel.value].steps.length,render);
  sel.onchange=()=>st.set(0);
 }});

/* ================= 2. Pointers, arrays, C-strings ================= */
sim({id:"pointers", t:"Pointer arithmetic & C-strings", group:"concept", cite:"§18.1 Arrays and Pointers, p.112; §18.2 Pointer Arithmetic, p.113; §18.3 Array Indexing, p.114; §18.5 The End of an Array, p.116; §19.1 C-Style Strings, p.120",
 blurb:"Move pointers through an array byte-accurately, hit the one-past-the-end slot, and watch strlen run off an unterminated string.",
 mount(root){
  root.innerHTML=`<div class="tabs"><button data-m="arr" class="on">int array</button><button data-m="str">C-string</button></div><div data-k="body"></div>`;
  const body=root.querySelector('[data-k=body]');
  const modes={arr:mountArr,str:mountStr};
  root.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{root.querySelectorAll('[data-m]').forEach(x=>x.classList.toggle('on',x===b)); modes[b.dataset.m](body);});
  mountArr(body);
  function mountArr(el){
    const base=0x1000, N=6; let a=[10,20,30,40,50,60], P={p:0,q:2}, cur='p', msg='int arr[6]; int *p = arr; int *q = arr + 2;';
    el.innerHTML=`<div class="mem" data-k="mem"></div>
    <div class="row"><label>Move <select data-k="who"><option>p</option><option>q</option></select></label>
    <button data-a="inc">++</button><button data-a="dec">--</button><button data-a="p2">+= 2</button><button data-a="m2">-= 2</button><button data-a="beg">= arr</button><button data-a="end">= arr + 6</button></div>
    <div class="row"><button data-a="read">read *ptr</button><button data-a="write">*ptr = 99</button><button data-a="idx">ptr[1]</button><button data-a="diff">q - p</button><button data-a="reset">Reset</button></div>
    <div class="out" data-k="msg"></div>`;
    const ok=i=>i>=0&&i<N;
    const draw=()=>{
      let cells='';
      for(let i=-1;i<=N+1;i++){
        const kind = i<0||i>N?'beyond':i===N?'end':'';
        const marks=['p','q'].filter(k=>P[k]===i).map(k=>`<span class="pm ${k}">${k}</span>`).join('');
        cells+=`<div class="cell ${kind}"><div class="ad">${hex(base+4*i)}</div><div class="cv">${ok(i)?a[i]:(i===N?'end':'??')}</div><div class="ci">${ok(i)?'arr['+i+']':(i===N?'one past':'outside')}</div><div class="pms">${marks}</div></div>`;
      }
      el.querySelector('[data-k=mem]').innerHTML=cells;
      const e=k=>`${k} = arr + ${P[k]}  (${hex(base+4*P[k])})`;
      el.querySelector('[data-k=msg]').innerHTML=`<div>${esc(e('p'))}<br>${esc(e('q'))}</div><div class="${/UB|undefined/.test(msg)?'bad':'ok'}">${esc(msg)}</div>`;
    };
    el.querySelector('[data-k=who]').onchange=ev=>cur=ev.target.value;
    el.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{
      const k=cur, i=P[k], A=b.dataset.a;
      const move=d=>{ P[k]+=d; const j=P[k]; msg = j<0||j>N ? `${k} = arr + ${j}: forming a pointer outside [arr, arr + 6] is already undefined behavior.` : `${k} moved ${d>0?'+':''}${d} elements = ${d*4>0?'+':''}${d*4} bytes (sizeof(int) is 4 here).`; };
      if(A==='inc')move(1); if(A==='dec')move(-1); if(A==='p2')move(2); if(A==='m2')move(-2);
      if(A==='beg'){P[k]=0;msg=`${k} = arr: the array name decays to &arr[0].`;}
      if(A==='end'){P[k]=N;msg=`${k} = arr + 6: one past the end. Legal to form and compare (loop end), never to dereference.`;}
      if(A==='read') msg= ok(i)?`*${k} is arr[${i}] = ${a[i]}. Same as ${k}[0] and *(arr + ${i}).`: `*${k} reads outside the array: undefined behavior.`;
      if(A==='write'){ if(ok(i)){a[i]=99; msg=`*${k} = 99 wrote arr[${i}].`;} else msg=`Writing through ${k} outside the array: undefined behavior (may corrupt another variable).`; }
      if(A==='idx') msg= ok(i+1)?`${k}[1] is *(${k} + 1) = arr[${i+1}] = ${a[i+1]}.`:`${k}[1] = *(${k} + 1) is outside the array: undefined behavior.`;
      if(A==='diff') msg=`q - p = ${P.q-P.p} (elements, not bytes: ${(P.q-P.p)*4} bytes apart).`;
      if(A==='reset'){a=[10,20,30,40,50,60];P={p:0,q:2};msg='Reset.';}
      draw();
    });
    draw();
  }
  function mountStr(el){
    let mem, term, walk=-1, timer=null, msg='';
    const reset=()=>{ mem=['h','e','l','l','o','\\0','X','Y','!','\\0']; term=true; walk=-1; msg='char s[6] = "hello"; — 5 letters plus the null terminator. The cells after it belong to some other variable.'; };
    reset();
    el.innerHTML=`<div class="mem" data-k="mem"></div><div class="row"><button data-a="run" class="pri">Run strlen(s)</button><button data-a="cut">s[2] = '\\0'</button><button data-a="rm">Overwrite terminator: s[5] = '!'</button><button data-a="reset">Reset</button></div><div class="out" data-k="msg"></div>`;
    const draw=()=>{
      el.querySelector('[data-k=mem]').innerHTML=mem.map((c,i)=>`<div class="cell ${i>=6?'beyond':''} ${i===walk?'walk':''}"><div class="ad">${hex(0x2000+i)}</div><div class="cv">${c==='\\0'?'\\0':"'"+c+"'"}</div><div class="ci">${i<6?'s['+i+']':'other data'}</div></div>`).join('');
      el.querySelector('[data-k=msg]').innerHTML=`<div class="${/undefined/.test(msg)?'bad':''}">${esc(msg)}</div>`;
    };
    el.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{
      clearInterval(timer); const A=b.dataset.a;
      if(A==='reset')reset();
      if(A==='cut'){mem[2]='\\0';msg="s[2] = '\\0': strlen now stops at index 2 and cout prints \"he\". sizeof(s) is still 6.";}
      if(A==='rm'){mem[5]='!';msg='No terminator inside s any more. Try strlen now.';}
      if(A==='run'){ walk=0; msg='const char *p = s; while (*p) ++p; return p - s;';
        timer=setInterval(()=>{ if(mem[walk]==='\\0'){ clearInterval(timer); msg = walk<6?`Found '\\0' at index ${walk}: strlen = ${walk}.`:`Found a '\\0' at index ${walk}, outside s. strlen "returned" ${walk} only by luck: reading past the array is undefined behavior.`; draw(); return; } walk++; if(walk>=mem.length){clearInterval(timer);msg='Ran off the end of memory: undefined behavior.';} draw(); },450); }
      draw();
    });
    draw();
  }
 }});

/* ================= 3. Heap lab ================= */
sim({id:"heap", t:"Heap lab: new, delete and the four classic bugs", group:"concept", cite:"§25.4 The new and delete Operators, p.158; §25.5 Dynamic Arrays, p.159; §25.7 Dynamic-Memory Errors, p.163",
 blurb:"Allocate, alias, delete and dereference. The lab flags leaks, double deletes, use-after-free and delete/delete[] mismatches as they happen.",
 mount(root){
  let S; const reset=()=>{S={ptr:{p:null,q:null},blocks:[],next:0x5000,log:[{ok:true,t:'int *p = nullptr, *q = nullptr;'}],leaked:new Set(),ended:false};};
  reset();
  root.innerHTML=`<div class="two"><div><div class="lbl">Stack (main)</div><div data-k="stack"></div></div><div><div class="lbl">Heap</div><div data-k="heap" class="heap"></div></div></div>
  <div class="row"><label>Act on <select data-k="who"><option>p</option><option>q</option></select></label>
  <button data-a="new">= new int(7)</button><button data-a="newa">= new int[3]</button><button data-a="copy">= other</button><button data-a="null">= nullptr</button></div>
  <div class="row"><button data-a="del">delete</button><button data-a="dela">delete[]</button><button data-a="read">read *ptr</button><button data-a="write">*ptr = 5</button><button data-a="end">End of main }</button><button data-a="reset">Reset</button></div>
  <div class="log" data-k="log"></div>`;
  const who=root.querySelector('[data-k=who]');
  const blk=a=>S.blocks.find(b=>b.addr===a);
  const scanLeaks=()=>{ S.blocks.forEach(b=>{ if(!b.freed && !S.leaked.has(b.addr) && (S.ended || (S.ptr.p!==b.addr && S.ptr.q!==b.addr))){ S.leaked.add(b.addr); S.log.push({ok:false,t:`LEAK: block ${hex(b.addr)} is still allocated but no pointer refers to it. It can never be deleted.`}); } }); };
  const draw=()=>{
    root.querySelector('[data-k=stack]').innerHTML=['p','q'].map(k=>{ const a=S.ptr[k], b=a&&blk(a); const st=S.ended?'gone':a===null?'nullptr':(b.freed?'dangling':'live');
      return `<div class="var ptr ${st==='dangling'?'bad':''}"><span class="vn">int *${k}</span><span class="vv">${S.ended?'—':a===null?'nullptr':hex(a)}</span><span class="va">${S.ended?'destroyed at }':st==='dangling'?'points to freed memory':a===null?'safe to delete, unsafe to dereference':'points to a live block'}</span></div>`;}).join('');
    root.querySelector('[data-k=heap]').innerHTML=S.blocks.length?S.blocks.map(b=>`<div class="blk ${b.freed?'freed':S.leaked.has(b.addr)?'leak':''}"><div class="ad">${hex(b.addr)}</div><div class="cv">${b.arr?'int['+b.vals.length+'] {'+b.vals.join(', ')+'}':b.vals[0]}</div><div class="ci">${b.freed?'freed':S.leaked.has(b.addr)?'leaked':'allocated'} · ${['p','q'].filter(k=>S.ptr[k]===b.addr).join(', ')||'no pointer'}</div></div>`).join(''):'<div class="muted">empty</div>';
    root.querySelector('[data-k=log]').innerHTML=S.log.slice().reverse().map(l=>`<div class="${l.ok?'ok':'bad'}">${esc(l.t)}</div>`).join('');
  };
  root.querySelectorAll('[data-a]').forEach(btn=>btn.onclick=()=>{
    const A=btn.dataset.a, k=who.value, o=k==='p'?'q':'p', a=S.ptr[k], b=a&&blk(a);
    if(A==='reset'){reset();draw();return;}
    if(S.ended){S.log.push({ok:false,t:'main has returned. Reset to start again.'});draw();return;}
    if(A==='new'||A==='newa'){ const nb={addr:S.next,arr:A==='newa',vals:A==='newa'?['?','?','?']:[7],freed:false}; S.next+=0x20; S.blocks.push(nb); S.ptr[k]=nb.addr; S.log.push({ok:true,t:`${k} = ${A==='new'?'new int(7)':'new int[3]'} → ${hex(nb.addr)}${A==='newa'?' (elements default-initialized: garbage)':''}`}); }
    if(A==='copy'){ S.ptr[k]=S.ptr[o]; S.log.push({ok:true,t:`${k} = ${o}: copies the address. Both now name the same block (or both null).`}); }
    if(A==='null'){ S.ptr[k]=null; S.log.push({ok:true,t:`${k} = nullptr.`}); }
    if(A==='del'||A==='dela'){
      const op=A==='del'?'delete':'delete[]';
      if(a===null) S.log.push({ok:true,t:`${op} ${k} on nullptr: allowed, does nothing.`});
      else if(b.freed) S.log.push({ok:false,t:`DOUBLE DELETE: ${hex(a)} was already freed. Undefined behavior — often a crash far away from here.`});
      else { if(b.arr!==(A==='dela')) S.log.push({ok:false,t:`MISMATCH: memory from ${b.arr?'new[]':'new'} must be released with ${b.arr?'delete[]':'delete'}. Undefined behavior.`});
        b.freed=true; S.log.push({ok:true,t:`${op} ${k}: block ${hex(a)} freed. ${k} still holds ${hex(a)} — it is now dangling. Consider ${k} = nullptr.`}); }
    }
    if(A==='read'||A==='write'){
      if(a===null) S.log.push({ok:false,t:`NULL DEREFERENCE: *${k} with ${k} == nullptr. Undefined behavior (usually a segfault).`});
      else if(b.freed) S.log.push({ok:false,t:`USE AFTER FREE: *${k} touches freed memory at ${hex(a)}. Undefined behavior; may "work".`});
      else if(A==='read') S.log.push({ok:true,t:`*${k} = ${b.vals[0]}`});
      else { b.vals[0]=5; S.log.push({ok:true,t:`*${k} = 5 (${k}[0])`}); }
    }
    if(A==='end'){ S.ended=true; S.log.push({ok:true,t:'} — p and q (automatic storage) are destroyed. Heap blocks are not.'}); }
    scanLeaks(); draw();
  });
  draw();
 }});

/* ================= 4. Big Three ================= */
sim({id:"big3", t:"Big Three: shallow vs deep copies", group:"concept", cite:"§27.1 Copy Constructor, p.174; §27.2 Assignment Operator, p.175; §27.3 Shallow and Deep Copies, p.176; §27.4 The Law of the Big Three, p.180",
 blurb:"Switch each of the Big Three between the compiler's version and yours, then step through copies, assignment and destruction.",
 mount(root){
  const code=["class Box {","  int *p;  // owns one heap int","public:","  Box(int v) : p(new int(v)) {}","  /* Big Three: see toggles */","  void set(int v) { *p = v; }","};","int main() {","  Box a(1);","  Box b = a;      // copy constructor","  b.set(9);","  Box c(5);","  c = a;          // assignment","}                 // c, b, a destroyed"];
  const steps=[9,10,11,12,13,14];
  root.innerHTML=`<div class="row tog"><label><input type="checkbox" data-t="cc"> Write deep copy constructor</label><label><input type="checkbox" data-t="as"> Write deep operator=</label><label><input type="checkbox" data-t="dt" checked> Write destructor</label></div>
  <div class="two"><div data-k="code"></div><div><div data-k="objs"></div><div class="lbl">Heap</div><div data-k="heap" class="heap"></div></div></div><div class="log" data-k="log"></div>${STEPBAR}`;
  const cfg=()=>({cc:root.querySelector('[data-t=cc]').checked,as:root.querySelector('[data-t=as]').checked,dt:root.querySelector('[data-t=dt]').checked});
  const run=(c,upto)=>{
    const H=[], O={}, log=[]; let id=1; const nb=v=>{const b={id:id++,v,freed:false,leak:false};H.push(b);return b.id;}; const g=i=>H.find(b=>b.id===i);
    const S=[
     ()=>{O.a=nb(1);log.push(['ok','Box a(1): constructor allocates H1.']);},
     ()=>{ if(c.cc){O.b=nb(g(O.a).v);log.push(['ok','Deep copy constructor: b gets its own new block.']);} else {O.b=O.a;log.push(['bad','Implicit copy constructor copies the pointer: a.p and b.p share one block (shallow copy).']);} },
     ()=>{ g(O.b).v=9; log.push(g(O.b)===g(O.a)?['bad','b.set(9) also changed a — they share the int.']:['ok','b.set(9) changes only b.']); },
     ()=>{O.c=nb(5);log.push(['ok','Box c(5): allocates a new block.']);},
     ()=>{ if(c.as){ g(O.c).freed=true; O.c=nb(g(O.a).v); log.push(['ok','Deep operator=: checks this != &rhs, deletes c\'s old block, allocates a copy of a\'s value.']); } else { const old=O.c; O.c=O.a; g(old).leak=true; log.push(['bad','Implicit operator= copies the pointer: c\'s old block is now unreachable (leak) and c shares a\'s block.']); } },
     ()=>{ for(const n of ['c','b','a']){ const blk=g(O[n]); if(!c.dt){ continue; } if(blk.freed) log.push(['bad',`~Box for ${n}: delete on an already-freed block — DOUBLE DELETE, undefined behavior.`]); else { blk.freed=true; log.push(['ok',`~Box for ${n}: deletes its block.`]); } }
       if(!c.dt){ H.forEach(b=>{ if(!b.freed) b.leak=true; }); log.push(['bad','No destructor: the implicit one does not delete what p points to. Every block leaks.']); }
       else H.forEach(b=>{ if(!b.freed) b.leak=true; });
       O.done=true; }
    ];
    for(let i=0;i<=upto;i++) S[i]();
    return {H,O,log};
  };
  const render=i=>{
    const c=cfg(), r=run(c,i);
    root.querySelector('[data-k=code]').innerHTML=codeBlock(code,steps[i]);
    root.querySelector('[data-k=objs]').innerHTML=['a','b','c'].filter(n=>r.O[n]).map(n=>`<div class="var ptr ${r.O.done?'gone':''}"><span class="vn">Box ${n}</span><span class="vv">p → H${r.O[n]}</span><span class="va">${r.O.done?'destroyed':(['a','b','c'].filter(m=>m!==n&&r.O[m]===r.O[n]).length?'shares with '+['a','b','c'].filter(m=>m!==n&&r.O[m]===r.O[n]).join(', '):'owns its block')}</span></div>`).join('');
    root.querySelector('[data-k=heap]').innerHTML=r.H.map(b=>`<div class="blk ${b.freed?'freed':b.leak?'leak':''}"><div class="ad">H${b.id}</div><div class="cv">${b.v}</div><div class="ci">${b.freed?'freed':b.leak?'leaked':'live'}</div></div>`).join('');
    root.querySelector('[data-k=log]').innerHTML=r.log.slice().reverse().map(([k,t])=>`<div class="${k}">${esc(t)}</div>`).join('');
    root.querySelector('[data-k=count]').textContent=`step ${i+1} of ${steps.length}`;
  };
  const st=stepper(root,()=>steps.length,render);
  root.querySelectorAll('[data-t]').forEach(t=>t.onchange=()=>render(st.get()));
 }});

/* ================= 5. Dispatch ================= */
sim({id:"dispatch", t:"Static vs dynamic binding (and slicing)", group:"concept", cite:"§17.2 Subtype Polymorphism, p.99; §17.3 Static and Dynamic Binding, p.101; §17.5 Member Lookup Revisited, p.103; §17.6 The override Keyword, p.105",
 blurb:"Pick how the object is reached and which member is called. See which function runs, and why.",
 mount(root){
  const code=["class Bird {","public:","  void talk() { cout << \"tweet\"; }        // not virtual","  virtual void fly() { cout << \"flap\"; }","  virtual ~Bird() {}","};","class Duck : public Bird {","public:","  void talk() { cout << \"quack\"; }       // hides Bird::talk","  void fly() override { cout << \"paddle\"; }","};"];
  const ways={
   obj:{s:"Duck d;  d.FN();", st:"Duck", dy:"Duck", how:"Called on an object directly: the static type is the dynamic type."},
   ref:{s:"Duck d;  Bird &b = d;  b.FN();", st:"Bird", dy:"Duck", how:"A Bird& bound to a Duck: static type Bird, dynamic type Duck."},
   ptr:{s:"Bird *p = new Duck;  p->FN();", st:"Bird", dy:"Duck", how:"A Bird* pointing at a Duck."},
   val:{s:"Duck d;  Bird b = d;  b.FN();", st:"Bird", dy:"Bird", how:"Copying into a Bird slices: only the Bird part is copied, so the object really is a Bird."},
   bird:{s:"Bird *p = new Bird;  p->FN();", st:"Bird", dy:"Bird", how:"A plain Bird."},
   dptr:{s:"Bird *p = new Bird;  Duck *d = static_cast<Duck*>(p);  d->fly();", st:"Duck", dy:"Bird", how:"Lying about the type with a cast: undefined behavior for non-virtual members too. dynamic_cast would return nullptr here."}};
  root.innerHTML=`${codeBlock(code)}<div class="row"><label>Reach it by <select data-k="w">${Object.entries(ways).map(([k,v])=>`<option value="${k}">${esc(v.s.replace(/FN/g,'…'))}</option>`).join('')}</select></label><label>Call <select data-k="f"><option value="talk">talk() — non-virtual</option><option value="fly">fly() — virtual</option></select></label></div><div class="out big" data-k="o"></div>
  <div class="two"><div class="vt"><b>Bird's vtable</b><br>fly → Bird::fly<br>~Bird → Bird::~Bird</div><div class="vt"><b>Duck's vtable</b><br>fly → Duck::fly<br>~Duck → Duck::~Duck</div></div><p class="fine">Vtables are how compilers usually implement virtual calls; the notes describe only the behavior (beyond the notes).</p>`;
  const go=()=>{
    const w=ways[root.querySelector('[data-k=w]').value], f=root.querySelector('[data-k=f]').value;
    let runs, why;
    if(root.querySelector('[data-k=w]').value==='dptr'){ runs='undefined behavior'; why=w.how; }
    else if(f==='talk'){ runs=w.st+'::talk → "'+(w.st==='Duck'?'quack':'tweet')+'"'; why=`talk is not virtual, so the compiler picks it from the static type (${w.st}) at compile time. The dynamic type (${w.dy}) is ignored.`; }
    else { runs=w.dy+'::fly → "'+(w.dy==='Duck'?'paddle':'flap')+'"'; why=`fly is virtual and called on ${root.querySelector('[data-k=w]').value==='obj'?'an object':'a reference/pointer'}: at run time the object's vtable decides, so the dynamic type (${w.dy}) wins.`; }
    root.querySelector('[data-k=o]').innerHTML=`<code>${esc(w.s.replace(/FN/g,f))}</code><div>Static type <b>${w.st}</b> · dynamic type <b>${w.dy}</b></div><div class="res">Runs: <b>${esc(runs)}</b></div><div>${esc(w.how)} ${esc(why)}</div>`;
  };
  root.querySelectorAll('select').forEach(s=>s.onchange=go); go();
 }});

/* ================= 6. Construction order ================= */
sim({id:"order", t:"Constructor & destructor order", group:"concept", cite:"§15.8 Member-Initialization Order, p.87; §16.1 Ordering of Constructors and Destructors, p.93",
 blurb:"Build a derived class with members and watch the exact order of constructor and destructor calls.",
 mount(root){
  root.innerHTML=`<div class="row tog"><label><input type="checkbox" data-t="bm" checked> Base has a member <code>Log bl</code></label><label><input type="checkbox" data-t="m1" checked> Derived member <code>Log first</code></label><label><input type="checkbox" data-t="m2" checked> Derived member <code>Log second</code></label><label><input type="checkbox" data-t="rev"> Initializer list written as <code>second(..), first(..)</code></label></div><div data-k="code"></div><div class="two"><ol class="seq" data-k="c"></ol><ol class="seq" data-k="d"></ol></div><p class="note" data-k="n"></p>`;
  const go=()=>{
    const t=k=>root.querySelector(`[data-t=${k}]`).checked;
    const mem=[t('m1')&&'first',t('m2')&&'second'].filter(Boolean);
    const lines=['struct Log { Log(const char*); ~Log(); };','struct Base {',...(t('bm')?['  Log bl;']:[]),'  Base()'+(t('bm')?' : bl("bl")':'')+' { /* Base body */ }','};','struct Derived : Base {',...mem.map(m=>`  Log ${m};`),'  Derived()'+(mem.length?' : '+(t('rev')?mem.slice().reverse():mem).map(m=>`${m}("${m}")`).join(', '):'')+' { /* Derived body */ }','};','int main() { Derived d; }'];
    root.querySelector('[data-k=code]').innerHTML=codeBlock(lines);
    const c=[...(t('bm')?['Log bl constructed']:[]),'Base body runs',...mem.map(m=>`Log ${m} constructed`),'Derived body runs'];
    const d=['Derived destructor body',...mem.slice().reverse().map(m=>`Log ${m} destroyed`),'Base destructor body',...(t('bm')?['Log bl destroyed']:[])];
    root.querySelector('[data-k=c]').innerHTML='<li class="h">Construction</li>'+c.map(x=>`<li>${esc(x)}</li>`).join('');
    root.querySelector('[data-k=d]').innerHTML='<li class="h">Destruction (at })</li>'+d.map(x=>`<li>${esc(x)}</li>`).join('');
    root.querySelector('[data-k=n]').textContent= t('rev')&&mem.length>1 ? 'The initializer list order changed, but the output did not: members are always initialized in declaration order. g++ -Wall warns (-Wreorder).' : 'Rule: base sub-object first (its members, then its body), then this class\'s members in declaration order, then this body. Destruction is the exact reverse.';
  };
  root.querySelectorAll('input').forEach(i=>i.onchange=go); go();
 }});

/* ================= 7. Linked list + iterator ================= */
sim({id:"list", t:"Doubly linked list & iterators", group:"concept", cite:"§28 Linked Lists, p.186; §28.3 Insertion and Removal at the End; §29 Implementing Iterators, p.199; §29.4 Iterator Invalidation, p.209",
 blurb:"Push, pop, insert and erase on a List<int> with first/last pointers and a live iterator. Erase without reassigning to see invalidation.",
 mount(root){
  let L, it, stale, nid, nv, msg;
  const reset=()=>{ nid=1; nv=10; L=[]; [10,20,30].forEach(v=>L.push({id:nid++,v})); nv=40; it=0; stale=false; msg='List<int> l = {10, 20, 30}; auto it = l.begin();'; };
  reset();
  root.innerHTML=`<div class="ll" data-k="ll"></div><div class="row"><button data-a="pf">push_front</button><button data-a="pb">push_back</button><button data-a="opf">pop_front</button><button data-a="opb">pop_back</button></div>
  <div class="row"><button data-a="beg">it = begin()</button><button data-a="inc">++it</button><button data-a="dec">--it</button><button data-a="ins">insert(it, x)</button><button data-a="er" class="pri">it = erase(it)</button><button data-a="erb">erase(it) — keep it</button><button data-a="rd">*it</button><button data-a="reset">Reset</button></div><div class="out" data-k="m"></div>`;
  const draw=()=>{
    const n=L.length;
    root.querySelector('[data-k=ll]').innerHTML = `<div class="nd ptrbox">first<br><b>${n?'N'+L[0].id:'null'}</b></div>` + L.map((x,i)=>`<div class="nd ${!stale&&it===i?'cur':''}"><div class="ad">N${x.id}</div><div class="cv">${x.v}</div><div class="ci">prev ${i?'N'+L[i-1].id:'null'}<br>next ${i<n-1?'N'+L[i+1].id:'null'}</div>${!stale&&it===i?'<div class="pm p">it</div>':''}</div>`).join('') + `<div class="nd ptrbox ${!stale&&it===n?'cur':''}">end()<br><b>null</b>${!stale&&it===n?'<div class="pm p">it</div>':''}</div><div class="nd ptrbox">last<br><b>${n?'N'+L[n-1].id:'null'}</b></div>`;
    root.querySelector('[data-k=m]').innerHTML=`<div>size() = ${n}${stale?' · <span class="bad">it is INVALID</span>':''}</div><div class="${/undefined|INVALID|REQUIRES/.test(msg)?'bad':'ok'}">${esc(msg)}</div>`;
  };
  root.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{
    const A=b.dataset.a, n=L.length;
    const need=()=>{ if(stale){msg='Using an invalidated iterator: undefined behavior. Reassign it first (it = begin()).';return false;} return true; };
    if(A==='reset')reset();
    if(A==='pf'){L.unshift({id:nid++,v:nv});nv+=10; if(!stale) it++; msg='push_front: new node\'s next = old first; old first\'s prev = new node; first = new node. Existing iterators stay valid.';}
    if(A==='pb'){L.push({id:nid++,v:nv});nv+=10; msg='push_back: new node\'s prev = old last; old last\'s next = new; last = new.';}
    if(A==='opf'){ if(!n) msg='pop_front on an empty list violates REQUIRES: undefined behavior.'; else { if(!stale&&it===0)stale=true; else if(!stale)it--; L.shift(); msg='pop_front: first = first->next; delete the old node; new first\'s prev = null.'+(stale?' it pointed there: INVALID now.':''); } }
    if(A==='opb'){ if(!n) msg='pop_back on an empty list violates REQUIRES: undefined behavior.'; else { if(!stale&&it===n-1)stale=true; L.pop(); msg='pop_back: last = last->prev; delete old node; new last\'s next = null.'+(stale?' it pointed there: INVALID now.':''); } }
    if(A==='beg'){stale=false;it=0;msg='it = begin(): iterator holding first.';}
    if(A==='inc'&&need()){ if(it===n) msg='++ on end() is undefined behavior (REQUIRES it is dereferenceable).'; else { it++; msg='++it: node = node->next.'; } }
    if(A==='dec'&&need()){ if(it===0) msg='-- on begin() is undefined behavior.'; else { it--; msg= it===n-1&&n? '--end(): needs last, which is why the course Iterator also stores a pointer to its list.' : '--it: node = node->prev.'; } }
    if(A==='ins'&&need()){ L.splice(it,0,{id:nid++,v:nv}); nv+=10; it++; msg='insert(it, x) inserts before it. Fix 4 pointers: new->prev, new->next, and the neighbours (or first if inserting at the front). it still points to the same node.'; }
    if((A==='er'||A==='erb')&&need()){ if(it===n) msg='erase(end()) is undefined behavior.'; else { L.splice(it,1); if(A==='erb'){stale=true;msg='The node it pointed to was deleted. it now holds a dangling Node*: INVALID.';} else msg='erase returns an iterator to the following node; reassigning keeps you safe.'; } }
    if(A==='rd'&&need()) msg= it===n?'*end() is undefined behavior.':`*it = ${L[it].v}`;
    draw();
  });
  draw();
 }});

/* ================= 8. Recursion ================= */
sim({id:"recursion", t:"Recursion: stack depth and call trees", group:"concept", cite:"§32 Recursion, p.226; §32.1 Tail Recursion, p.230; §32.2 Kinds of Recursion, p.232; §38.2 Tower of Hanoi, p.291",
 blurb:"Watch linear, tail and tree recursion unfold one call at a time, with the live stack and the full call tree.",
 mount(root){
  const F={
   fact:{lab:"fact(n) — linear", max:7, code:["int fact(int n) {","  if (n <= 1) return 1;","  return n * fact(n - 1);   // work after the call","}"],
     gen(n,ev){ const go=k=>{ ev.push(['call',`fact(${k})`]); const r=k<=1?1:k*go(k-1); ev.push(['ret',`fact(${k})`,r]); return r; }; go(n); }},
   tail:{lab:"fact_tail(n, acc) — tail", max:7, code:["int fact_tail(int n, int acc = 1) {","  if (n <= 1) return acc;","  return fact_tail(n - 1, acc * n);  // nothing after","}"],
     gen(n,ev){ const go=(k,a)=>{ ev.push(['call',`fact_tail(${k}, ${a})`]); const r=k<=1?a:go(k-1,a*k); ev.push(['ret',`fact_tail(${k}, ${a})`,r]); return r; }; go(n,1); }},
   fib:{lab:"fib(n) — tree", max:6, code:["int fib(int n) {","  if (n <= 1) return n;","  return fib(n - 1) + fib(n - 2);","}"],
     gen(n,ev){ const go=k=>{ ev.push(['call',`fib(${k})`]); const r=k<=1?k:go(k-1)+go(k-2); ev.push(['ret',`fib(${k})`,r]); return r; }; go(n); }},
   hanoi:{lab:"hanoi(n, from, to) — tree", max:4, code:["void hanoi(int n, int from, int to) {","  if (n == 0) return;","  int spare = 6 - from - to;","  hanoi(n - 1, from, spare);","  cout << from << \"->\" << to << \" \";","  hanoi(n - 1, spare, to);","}"],
     gen(n,ev){ const go=(k,f,t)=>{ ev.push(['call',`hanoi(${k}, ${f}, ${t})`]); if(k>0){ const s=6-f-t; go(k-1,f,s); ev.push(['out',`${f}->${t}`]); go(k-1,s,t);} ev.push(['ret',`hanoi(${k}, ${f}, ${t})`,'']); }; go(n,1,3); }}
  };
  root.innerHTML=`<div class="row"><label>Function <select data-k="f">${Object.entries(F).map(([k,v])=>`<option value="${k}">${v.lab}</option>`).join('')}</select></label><label>n <input type="number" data-k="n" value="4" min="0" max="7"></label><label class="tog" data-k="tcol"><input type="checkbox" data-k="tco"> Compiler reuses frame (tail-call optimization)</label></div>
  <div data-k="code"></div><div class="two"><div><div class="lbl">Live stack (top first)</div><div data-k="stk" class="cstack"></div></div><div><div class="lbl">Call tree so far</div><div data-k="tree" class="tree"></div></div></div><div class="out" data-k="stats"></div>${STEPBAR}<div class="row"><button data-k="play">Play to end</button></div>`;
  let ev=[];
  const build=()=>{ const k=root.querySelector('[data-k=f]').value, inp=root.querySelector('[data-k=n]'); let n=Math.max(0,Math.min(F[k].max,+inp.value||0)); inp.value=n; ev=[]; F[k].gen(n,ev); root.querySelector('[data-k=code]').innerHTML=codeBlock(F[k].code); root.querySelector('[data-k=tcol]').style.display=k==='tail'?'':'none'; };
  const render=i=>{
    const tco=root.querySelector('[data-k=f]').value==='tail'&&root.querySelector('[data-k=tco]').checked;
    let stack=[], tree=[], depth=0, maxd=0, calls=0, out=[];
    for(let j=0;j<=i;j++){ const e=ev[j];
      if(e[0]==='call'){ calls++; if(tco&&stack.length) stack[stack.length-1]=e[1]; else stack.push(e[1]); tree.push(`<div style="padding-left:${Math.min(stack.length-1,8)*14}px" class="${j===i?'hi':''}">→ ${esc(e[1])}</div>`); }
      else if(e[0]==='ret'){ if(stack.length) stack.pop(); if(tco) { } tree.push(`<div style="padding-left:${Math.min(stack.length,8)*14}px" class="ret ${j===i?'hi':''}">← ${esc(e[1])}${e[2]!==''?' returns '+e[2]:''}</div>`); }
      else out.push(e[1]);
      maxd=Math.max(maxd,stack.length);
    }
    root.querySelector('[data-k=stk]').innerHTML=stack.slice().reverse().map((s,k)=>`<div class="frame ${k===0?'top':''}"><div class="fname">${esc(s)}</div></div>`).join('')||'<div class="muted">empty — done</div>';
    const tb=root.querySelector('[data-k=tree]'); tb.innerHTML=tree.slice(-40).join(''); tb.scrollTop=tb.scrollHeight;
    root.querySelector('[data-k=stats]').innerHTML=`Calls so far: <b>${calls}</b> · current depth <b>${stack.length}</b> · max depth <b>${maxd}</b>${out.length?' · output: <code>'+esc(out.join(' '))+'</code>':''}${tco?'<div class="ok">With frame reuse, depth never exceeds 1: a tail call can become a jump.</div>':''}`;
    root.querySelector('[data-k=count]').textContent=`event ${i+1} of ${ev.length}`;
  };
  build();
  const st=stepper(root,()=>ev.length,render);
  const re=()=>{build();st.set(0);};
  root.querySelector('[data-k=f]').onchange=re; root.querySelector('[data-k=n]').onchange=re; root.querySelector('[data-k=tco]').onchange=()=>render(st.get());
  root.querySelector('[data-k=play]').onclick=()=>st.set(ev.length-1);
 }});

/* ================= 9. BST ================= */
sim({id:"bst", t:"Binary search tree lab (P6)", group:"concept", cite:"§33.2 Trees, p.236; Tree Traversals; §34 Binary Search Trees, p.241; §34.1 The BinarySearchTree Interface, p.243",
 blurb:"Insert, find, traverse and query a BST. Insert sorted data to watch it degenerate into a linked list.",
 mount(root){
  let T=null, hi=new Set(), msg='Started with 50, 30, 70, 20, 40, 60, 80 inserted in that order: a perfectly balanced tree.';
  const ins=(t,v)=>{ if(!t) return {v,l:null,r:null}; if(v<t.v) t.l=ins(t.l,v); else if(v>t.v) t.r=ins(t.r,v); return t; };
  const size=t=>t?1+size(t.l)+size(t.r):0, height=t=>t?1+Math.max(height(t.l),height(t.r)):0;
  const trav=(t,o,a)=>{ if(!t) return a; if(o==='pre')a.push(t.v); trav(t.l,o,a); if(o==='in')a.push(t.v); trav(t.r,o,a); if(o==='post')a.push(t.v); return a; };
  [50,30,70,20,40,60,80].forEach(v=>{T=ins(T,v);});
  root.innerHTML=`<div class="row"><label>Value <input type="number" data-k="v" value="42"></label><button data-a="ins" class="pri">insert</button><button data-a="find">find</button><button data-a="mgt">min_greater_than</button></div>
  <div class="row"><button data-a="rand">Insert 7 random</button><button data-a="sorted">Insert 1..7 in order</button><button data-a="in">in-order</button><button data-a="pre">pre-order</button><button data-a="post">post-order</button><button data-a="clr">Clear</button></div>
  <div class="fig bst" data-k="fig"></div><div class="out" data-k="m"></div>`;
  const draw=()=>{
    const pos=[]; let x=0; const lay=(t,d)=>{ if(!t)return; lay(t.l,d+1); pos.push({t,x:x++,d}); lay(t.r,d+1); }; lay(T,0);
    const n=pos.length, h=height(T), W=Math.max(320,n*46), H=Math.max(120,h*62+30);
    const P=new Map(pos.map(p=>[p.t,{x:(p.x+0.5)*W/Math.max(n,1),y:30+p.d*62}]));
    let s=`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin meet" role="img" aria-label="Binary search tree">`;
    pos.forEach(p=>{ const a=P.get(p.t); [p.t.l,p.t.r].forEach(c=>{ if(c){ const b=P.get(c); s+=`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="edge"/>`; } }); });
    pos.forEach(p=>{ const a=P.get(p.t); s+=`<g class="tn ${hi.has(p.t)?'hit':''}"><circle cx="${a.x}" cy="${a.y}" r="17"/><text x="${a.x}" y="${a.y+5}" text-anchor="middle">${p.t.v}</text></g>`; });
    root.querySelector('[data-k=fig]').innerHTML=n?s+'</svg>':'<div class="muted pad">Empty tree</div>';
    root.querySelector('[data-k=m]').innerHTML=`size ${size(T)} · height ${height(T)}${n?` · best possible height ${Math.ceil(Math.log2(n+1))}`:''}<div>${esc(msg)}</div>`;
  };
  root.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{
    const A=b.dataset.a, v=Math.round(+root.querySelector('[data-k=v]').value); hi=new Set();
    if(A==='ins'){ if(size(T)>=31){msg='Lab limit: 31 nodes.';} else { const had=trav(T,'in',[]).includes(v); T=ins(T,v); msg=had?`${v} already present: a set ignores duplicates.`:`Inserted ${v}: compared down one path, O(height).`; } }
    if(A==='rand'){ for(let i=0;i<7&&size(T)<31;i++) T=ins(T,Math.floor(Math.random()*99)+1); msg='Random order tends to give height near log n.'; }
    if(A==='sorted'){ T=null; for(let i=1;i<=7;i++) T=ins(T,i); msg='Sorted inserts: every node goes right. Height 7 = n — find is now O(n).'; }
    if(A==='clr'){T=null;msg='Cleared. A real BST destroys nodes in post-order.';}
    if(A==='find'){ let t=T, path=[]; while(t){ hi.add(t); path.push(t.v); if(v===t.v)break; t=v<t.v?t.l:t.r; } msg=`find(${v}): visited ${path.join(' → ')||'nothing'} — ${t?'found':'not found (fell off at nullptr)'}. ${path.length} comparisons.`; }
    if(A==='mgt'){ let t=T, best=null, path=[]; while(t){ hi.add(t); path.push(t.v); if(t.v>v){best=t.v;t=t.l;} else t=t.r; } msg=`min_greater_than(${v}): path ${path.join(' → ')||'—'} → ${best===null?'none (nullptr)':best}. Going left whenever the node qualifies, right otherwise.`; }
    if(['in','pre','post'].includes(A)){ const seq=trav(T,A,[]); msg=`${A}-order: ${seq.join(', ')||'(empty)'}`+(A==='in'?' — sorted, always, for a valid BST.':A==='pre'?' — root first: inserting in this order rebuilds the same tree (copy).':' — children before parent: the order to delete nodes.'); }
    draw();
  });
  draw();
 }});

/* ================= 10. Exceptions ================= */
sim({id:"exceptions", t:"Exceptions & stack unwinding", group:"concept", cite:"§36.4 Exceptions, p.253; Exception Objects; Try/Catch Blocks; Exception Propagation",
 blurb:"Choose what is thrown and which handlers exist. Step through unwinding: frames popped, destructors run, handler chosen.",
 mount(root){
  root.innerHTML=`<div class="row"><label>b() throws <select data-k="ty"><option value="int">int (42)</option><option value="Derived">Derived (: Base)</option><option value="string">std::string</option></select></label><label>a() has <select data-k="ah"><option value="none">no try/catch</option><option value="int">catch (int)</option><option value="BaseVal">catch (Base e)  — by value</option></select></label><label>main has <select data-k="mh"><option value="Base">catch (const Base &)</option><option value="all">catch (...)</option><option value="none">no catch</option></select></label></div>
  <div data-k="code"></div><ol class="seq" data-k="seq"></ol>`;
  const go=()=>{
    const ty=root.querySelector('[data-k=ty]').value, ah=root.querySelector('[data-k=ah]').value, mh=root.querySelector('[data-k=mh]').value;
    const thr= ty==='int'?'throw 42;':ty==='Derived'?'throw Derived();':'throw std::string("oops");';
    const aCatch= ah==='none'?['  b();']:['  try { b(); }', ah==='int'?'  catch (int x) { cout << "a caught " << x; }':'  catch (Base e) { cout << "a caught Base"; }  // copies, slices'];
    const mCatch= mh==='none'?['  a();']:['  try { a(); cout << "after"; }', mh==='Base'?'  catch (const Base &e) { cout << "main caught"; }':'  catch (...) { cout << "main caught something"; }'];
    root.querySelector('[data-k=code]').innerHTML=codeBlock(['struct Guard { const char *n; ~Guard() { cout << "~" << n; } };','void b() {','  Guard gb{"gb"};','  '+thr,'}','void a() {','  Guard ga{"ga"};',...aCatch,'  cout << "a resumes";','}','int main() {','  Guard gm{"gm"};',...mCatch,'}']);
    const s=[`b() executes ${thr} — an exception object is created.`,'Search b(): no try block. Unwind b: ~gb runs, frame popped.'];
    const matchA = ah==='int'&&ty==='int' || ah==='BaseVal'&&ty==='Derived';
    const matchM = mh==='all' || mh==='Base'&&ty==='Derived';
    if(ah!=='none'){ s.push(`a()'s handler ${ah==='int'?'catch (int)':'catch (Base e)'} ${matchA?'matches':'does not match '+(ty==='string'?'std::string':ty)}.`); }
    if(matchA){ s.push(ah==='BaseVal'?'Handler runs with a sliced copy of the Derived object (catch by reference to avoid this).':'Handler runs: prints "a caught 42".'); s.push('Execution continues after the try/catch in a(): "a resumes".'); s.push('a returns normally: ~ga runs. main continues: "after". End of main: ~gm.'); }
    else { s.push('Unwind a: ~ga runs, frame popped.');
      if(mh!=='none') s.push(`main's handler ${mh==='Base'?'catch (const Base &)':'catch (...)'} ${matchM?'matches':'does not match'}.`);
      if(matchM){ s.push('"after" is skipped — control jumped out of the try block. Handler runs.'); s.push('main finishes: ~gm runs.'); }
      else s.push('No handler anywhere: std::terminate() is called. Whether remaining destructors (gm) run is implementation-defined.'); }
    root.querySelector('[data-k=seq]').innerHTML=s.map(x=>`<li class="${/terminate|slic/.test(x)?'bad':''}">${esc(x)}</li>`).join('');
  };
  root.querySelectorAll('select').forEach(x=>x.onchange=go); go();
 }});

/* ================= 11. const judge ================= */
sim({id:"constjudge", t:"Be the compiler: const rules", group:"concept", cite:"§9 The const Keyword, p.43; §9.1 References and const, p.44; §9.2 Pointers and const, p.44; §9.3 const Conversions, p.45",
 blurb:"Decide whether each statement compiles. Every answer was checked with g++ -std=c++17.",
 mount(root){
  let score=0, done=0;
  root.innerHTML=`<div class="out" data-k="s"></div><div data-k="list"></div>`;
  const upd=()=>root.querySelector('[data-k=s]').innerHTML=`Score <b>${score}</b> / ${done} answered of ${CONSTJ.length}`;
  root.querySelector('[data-k=list]').innerHTML=CONSTJ.map((q,i)=>`<div class="cj" data-i="${i}"><pre class="cb"><code>${esc(q.setup)}${q.setup&&q.stmt?'\n':''}${esc(q.stmt)}</code></pre><div class="row"><button data-g="1">Compiles</button><button data-g="0">Compile error</button></div><div class="ans"></div></div>`).join('');
  root.querySelectorAll('.cj').forEach(el=>el.querySelectorAll('[data-g]').forEach(b=>b.onclick=()=>{
    if(el.dataset.done)return; const q=CONSTJ[+el.dataset.i], right=(b.dataset.g==='1')===q.ok; el.dataset.done=1; done++; if(right)score++;
    b.classList.add(right?'right':'wrong'); el.querySelector('.ans').innerHTML=`<span class="${right?'ok':'bad'}">${right?'Correct':'Not quite'}: ${q.ok?'compiles':'compile error'}.</span> ${esc(q.why)}`; upd(); }));
  upd();
 }});

/* ================= 12. Build & link ================= */
sim({id:"build", t:"Build & link: which stage fails?", group:"concept", cite:"§5.1 Code Organization in C++, p.19; §5.2 The Compilation Process, p.20; Include Guards; Compiling Templates (§23.2)",
 blurb:"Break a three-file project in realistic ways and see whether the preprocessor, compiler or linker complains — and what the message looks like.",
 mount(root){
  const opts=[
   ['cmd',true,'stats.cpp is on the g++ command line'],
   ['inc',true,'main.cpp has #include "stats.hpp"'],
   ['guard',true,'stats.hpp has an include guard'],
   ['twice',false,'main.cpp includes stats.hpp twice (directly and via util.hpp)'],
   ['hdrdef',false,'A non-inline function body is written in stats.hpp'],
   ['sig',false,'stats.cpp defines mean(vector<double>) but stats.hpp declares mean(const vector<double>&)'],
   ['tmpl',false,'A function template\'s body is in stats.cpp instead of stats.hpp'],
   ['typo',false,'stats.hpp is misspelled in the #include ("stat.hpp")']];
  root.innerHTML=`<div class="tog col">${opts.map(([k,d,l])=>`<label><input type="checkbox" data-o="${k}" ${d?'checked':''}> ${esc(l)}</label>`).join('')}</div><div class="out" data-k="o"></div>`;
  const go=()=>{
    const o=k=>root.querySelector(`[data-o=${k}]`).checked;
    const cmd=`g++ --std=c++17 -Wall -Werror -pedantic -g main.cpp ${o('cmd')?'stats.cpp ':''}-o main`;
    let stage='', msg='', why='';
    if(o('typo')&&o('inc')){ stage='Preprocessor'; msg='main.cpp:2:10: fatal error: stat.hpp: No such file or directory'; why='#include could not find the file to paste. Nothing else is even tried.'; }
    else if(!o('inc')){ stage='Compiler (main.cpp)'; msg="main.cpp:6:15: error: 'mean' was not declared in this scope"; why='Each .cpp is compiled alone. Without the header, main.cpp has never seen a declaration of mean.'; }
    else if(o('twice')&&!o('guard')){ stage='Compiler (main.cpp)'; msg="stats.hpp:4:8: error: redefinition of 'struct Summary'"; why='Pasting the header twice defines its struct twice in one translation unit. An include guard (#ifndef/#define/#endif) or #pragma once makes the second paste empty.'; }
    else if(o('hdrdef')){ stage='Linker'; msg="/usr/bin/ld: stats.o: in function `count(...)': multiple definition of `count(...)'; main.o: first defined here"; why='Both main.cpp and stats.cpp paste the header, so both object files contain a definition. The one-definition rule allows only one (mark it inline, or move the body to stats.cpp). An include guard does not help: it works per translation unit.'; }
    else if(!o('cmd')){ stage='Linker'; msg="/usr/bin/ld: main.o: in function `main': undefined reference to `mean(std::vector<double> const&)'"; why='main.cpp compiled fine against the declaration, but no object file supplies the definition.'; }
    else if(o('sig')){ stage='Linker'; msg="undefined reference to `mean(std::vector<double> const&)'"; why='In C++ the parameter types are part of the function\'s identity (overloading). stats.cpp defined a different function, so the one main calls has no definition.'; }
    else if(o('tmpl')){ stage='Linker'; msg="undefined reference to `int max_of<int>(...)'"; why='A template is only a recipe. main.cpp needed max_of<int> but could not see the body to instantiate it; stats.cpp saw the body but never needed int. Template bodies belong in headers.'; }
    else { stage='Success'; msg='$ ./main  — builds and runs.'; why='Every .cpp compiled on its own, and the linker found exactly one definition for every function used.'; }
    root.querySelector('[data-k=o]').innerHTML=`<code class="cmd">$ ${esc(cmd)}</code><div class="res ${stage==='Success'?'ok':'bad'}">Stage: <b>${esc(stage)}</b></div><pre class="cb err"><code>${esc(msg)}</code></pre><div>${esc(why)}</div><p class="fine">Messages show the typical shape of g++/ld output; exact wording varies by version.</p>`;
  };
  root.querySelectorAll('input').forEach(i=>i.onchange=go); go();
 }});

/* ================= 13. Complexity ================= */
sim({id:"complexity", t:"Growth rates, side by side", group:"concept", cite:"§21 Time Complexity, p.133; §22 Sorted Data Structures, p.135; §34 Binary Search Trees, p.241",
 blurb:"Drag n and compare how many steps each operation from the notes needs, and how long that takes at 10⁸ simple steps per second.",
 mount(root){
  const R=[['O(1)','unsorted array set: insert (append)',n=>1],['O(log n)','sorted set contains (binary search); balanced BST find',n=>Math.max(1,Math.log2(n))],['O(n)','unsorted set contains; sorted insert (shift); degenerate BST find',n=>n],['O(n log n)','good sorting algorithms',n=>n*Math.max(1,Math.log2(n))],['O(n²)','nested loops; insertion sort on reversed data',n=>n*n],['O(2ⁿ)','all subsets; naive fib',n=>Math.pow(2,Math.min(n,1024))]];
  root.innerHTML=`<label class="wide">n = <b data-k="nv"></b><input type="range" data-k="n" min="0" max="60" value="20"></label><div data-k="rows"></div><p class="fine">Assumed speed: 10⁸ simple steps per second, for intuition only. Bar length is logarithmic.</p>`;
  const fmt=x=>x<1e6?Math.round(x).toLocaleString():x.toExponential(1).replace('e+',' × 10^');
  const tm=s=>s<1e-6?'< 1 µs':s<1e-3?(s*1e6).toFixed(0)+' µs':s<1?(s*1e3).toFixed(0)+' ms':s<3600?s.toFixed(1)+' s':s<3.15e7?(s/3600).toFixed(1)+' h':s/3.15e7<1e6?(s/3.15e7).toFixed(0)+' years':'longer than the universe has existed';
  const go=()=>{ const k=+root.querySelector('[data-k=n]').value; const n=Math.round(Math.pow(10,k/10)); root.querySelector('[data-k=nv]').textContent=n.toLocaleString();
    const vals=R.map(r=>r[2](n)); const top=Math.log10(Math.max(vals[4],10));
    root.querySelector('[data-k=rows]').innerHTML=R.map((r,i)=>{ const v=vals[i]; const w=isFinite(v)?Math.max(2,Math.log10(Math.max(v,1))/Math.max(top,1)*100):100; return `<div class="bar"><div class="bl"><b>${r[0]}</b> <span class="muted">${esc(r[1])}</span></div><div class="bt"><div class="bf" style="width:${Math.min(100,w)}%"></div></div><div class="bv">${isFinite(v)?fmt(v):'astronomical'} steps · ${isFinite(v)?tm(v/1e8):'—'}</div></div>`; }).join(''); };
  root.querySelector('[data-k=n]').oninput=go; go();
 }});

/* ================= P1 Stats ================= */
sim({id:"stats", t:"P1 · Statistics workbench", group:"project", cite:"§6 Testing, p.24–25; §5.3 Specification Comments (RMEs), p.21",
 blurb:"Type a data set and see every summary statistic with the working shown — use it to hand-check your P1 test cases.",
 mount(root){
  root.innerHTML=`<label class="wide">Data (spaces, commas or new lines)<textarea data-k="d" rows="3">6 7 8 9 10 1 2 3 4 5 5</textarea></label><label class="wide">Percentile p = <b data-k="pv"></b><input type="range" data-k="p" min="0" max="100" value="25"></label>
  <div class="row"><button data-s="simple">Simple case</button><button data-s="one">Size 1 (edge)</button><button data-s="tie">Two modes (edge)</button><button data-s="neg">Negatives & decimals</button></div><div data-k="o" class="statgrid"></div><p class="fine">Percentile uses linear interpolation between closest ranks (rank = p(n − 1) + 1, 1-indexed), the method in recent P1 specs; confirm against your term's spec. Standard deviation is the sample version (n − 1).</p>`;
  const sets={simple:'1 2 3 2',one:'5',tie:'1 1 2 2',neg:'-1.5 0 2.25 -1.5 4'};
  root.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{root.querySelector('[data-k=d]').value=sets[b.dataset.s];go();});
  const go=()=>{
    const v=root.querySelector('[data-k=d]').value.split(/[\s,]+/).filter(x=>x!=='').map(Number).filter(x=>!isNaN(x));
    const p=+root.querySelector('[data-k=p]').value/100; root.querySelector('[data-k=pv]').textContent=p.toFixed(2);
    const n=v.length; const o=root.querySelector('[data-k=o]');
    if(!n){o.innerHTML='<div class="bad">Empty: every function except count and sum REQUIRES a non-empty vector, so there is nothing valid to compute.</div>';return;}
    const s=[...v].sort((a,b)=>a-b), sum=v.reduce((a,b)=>a+b,0), mean=sum/n;
    const med=n%2?s[(n-1)/2]:(s[n/2-1]+s[n/2])/2;
    let mode=s[0],best=0; for(let i=0;i<n;){let j=i;while(j<n&&s[j]===s[i])j++; if(j-i>best){best=j-i;mode=s[i];} i=j;}
    const sd=n>1?Math.sqrt(s.reduce((a,x)=>a+(x-mean)**2,0)/(n-1)):NaN;
    const rank=p*(n-1)+1, k=Math.floor(rank), d=rank-k, pct= k>=n? s[n-1] : s[k-1]+d*(s[k]-s[k-1]);
    const f=x=>isNaN(x)?'undefined (n = 1)':(+x.toFixed(4)).toString();
    const cells=[['count',n,'v.size()'],['sum',f(sum),'add every value; use double'],['mean',f(mean),`${f(sum)} / ${n}`],['median',f(med),n%2?`sorted[${(n-1)/2}]`:`(sorted[${n/2-1}] + sorted[${n/2}]) / 2`],['mode',f(mode),`appears ${best}×; smallest wins ties`],['min',f(s[0]),''],['max',f(s[n-1]),''],['stdev',f(sd),'√(Σ(x − mean)² / (n − 1))'],[`percentile(${p.toFixed(2)})`,f(pct),`rank ${f(rank)} → k = ${k}, d = ${f(d)}`]];
    o.innerHTML=`<div class="sorted">sorted: ${s.map(f).join(', ')}</div>`+cells.map(c=>`<div class="st"><div class="lbl">${c[0]}</div><div class="sv">${c[1]}</div><div class="fine">${esc(c[2])}</div></div>`).join('');
  };
  root.querySelector('[data-k=d]').oninput=go; root.querySelector('[data-k=p]').oninput=go; go();
 }});

/* ================= P2 Seam carving ================= */
sim({id:"seam", t:"P2 · Seam carving, step by step", group:"project", cite:"§11 Abstract Data Types in C, p.54; §11.3 Abstraction Layers, p.60 (Image over Matrix)",
 blurb:"Compute the energy matrix, the cumulative cost matrix and the minimal vertical seam on a small image, then remove it and repeat.",
 mount(root){
  let img, W, H, view='px', seam=null, msg='';
  const pal=[[230,57,70],[241,250,238],[168,218,220],[69,123,157],[29,53,87],[255,183,3],[33,158,188]];
  const reset=()=>{ H=6; W=8; img=[]; for(let r=0;r<H;r++){ const row=[]; for(let c=0;c<W;c++){ const base=pal[(Math.random()*pal.length)|0]; row.push(base.map(x=>Math.max(0,Math.min(255,x+((Math.random()*40-20)|0))))); } img.push(row);} seam=null; view='px'; msg='Random 8×6 image. Step through the pipeline.'; };
  const sq=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
  const energy=()=>{ const E=[...Array(H)].map(()=>Array(W).fill(0)); let mx=0;
    for(let r=1;r<H-1;r++) for(let c=1;c<W-1;c++){ E[r][c]=sq(img[r-1][c],img[r+1][c])+sq(img[r][c-1],img[r][c+1]); mx=Math.max(mx,E[r][c]); }
    for(let r=0;r<H;r++) for(let c=0;c<W;c++) if(r===0||c===0||r===H-1||c===W-1) E[r][c]=mx; return E; };
  const cost=E=>{ const C=E.map(r=>r.slice()); for(let r=1;r<H;r++) for(let c=0;c<W;c++){ let m=Infinity; for(let k=Math.max(0,c-1);k<=Math.min(W-1,c+1);k++) m=Math.min(m,C[r-1][k]); C[r][c]=E[r][c]+m; } return C; };
  const findSeam=C=>{ const s=Array(H); let b=0; for(let c=1;c<W;c++) if(C[H-1][c]<C[H-1][b]) b=c; s[H-1]=b;
    for(let r=H-2;r>=0;r--){ const lo=Math.max(0,s[r+1]-1), hi=Math.min(W-1,s[r+1]+1); let m=lo; for(let c=lo+1;c<=hi;c++) if(C[r][c]<C[r][m]) m=c; s[r]=m; } return s; };
  const k=x=>x>=10000?Math.round(x/1000)+'k':x>=1000?(x/1000).toFixed(1)+'k':String(x);
  root.innerHTML=`<div class="row"><button data-a="px">1 · Pixels</button><button data-a="en">2 · Energy</button><button data-a="co">3 · Cost</button><button data-a="se" class="pri">4 · Find seam</button><button data-a="rm">5 · Remove seam</button><button data-a="new">New image</button></div><div class="grid" data-k="g"></div><div class="out" data-k="m"></div>
  <details><summary>The rules used</summary><p>energy(r,c) = squared_difference(N, S) + squared_difference(W, E), where squared_difference sums the squared R, G, B differences. Border pixels get the maximum interior energy.</p><p>cost(0,c) = energy(0,c). cost(r,c) = energy(r,c) + min of cost(r−1, c−1 … c+1), clipped at the edges.</p><p>Seam: start at the minimum cost in the bottom row, then repeatedly move to the minimum of the up-to-three cells above. Ties go to the leftmost column.</p><p class="fine">From recent published P2 specs; check your term's spec for exact names and tie rules.</p></details>`;
  const draw=()=>{
    const E=energy(), C=cost(E);
    const g=root.querySelector('[data-k=g]'); g.style.gridTemplateColumns=`repeat(${W},minmax(0,1fr))`;
    let cells='';
    for(let r=0;r<H;r++) for(let c=0;c<W;c++){ const p=img[r][c], on=seam&&seam[r]===c; const txt=view==='en'?k(E[r][c]):view==='co'?k(C[r][c]):''; const lum=(p[0]*299+p[1]*587+p[2]*114)/1000;
      cells+=`<div class="px ${on?'seam':''} ${view!=='px'?'num':''}" style="${view==='px'?`background:rgb(${p})`:''}" title="(${r},${c})"><span style="${view==='px'?`color:${lum>140?'#000':'#fff'}`:''}">${txt}</span></div>`; }
    g.innerHTML=cells; root.querySelector('[data-k=m]').innerHTML=`${W} × ${H}. ${esc(msg)}`;
  };
  root.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{
    const A=b.dataset.a;
    if(A==='new') reset();
    if(A==='px'){view='px';msg='Each pixel is three Matrix channels underneath (Image is layered on Matrix).';}
    if(A==='en'){view='en';msg='Energy is high where neighbours differ sharply. Borders take the interior max so seams avoid edges-only bias.';}
    if(A==='co'){view='co';msg='Each cell = its energy + the cheapest of the up-to-3 cells above. The bottom row holds the total cost of the best seam ending there.';}
    if(A==='se'){ if(view==='px')view='co'; seam=findSeam(cost(energy())); msg=`Seam columns top→bottom: ${seam.join(', ')}. Traced upward from the bottom-row minimum.`; }
    if(A==='rm'){ if(W<=3){msg='Stop at width 3: energy needs interior pixels.';} else { const s=seam||findSeam(cost(energy())); img=img.map((row,r)=>row.filter((_,c)=>c!==s[r])); W--; seam=null; msg='Seam removed: copy every pixel except the seam into a narrower image. Energy must be recomputed now.'; } }
    draw();
  });
  reset(); draw();
 }});

/* ================= P3 Euchre ================= */
sim({id:"euchre", t:"P3 · Euchre card ordering & strategy", group:"project", cite:"§23.1 Operator Overloading, p.138; §30.4 Comparators, p.220; §17 Polymorphism, p.98",
 blurb:"See how trump and the led suit reorder all 24 cards, decide tricks, and check Simple Player's trump-making decisions.",
 mount(root){
  const SU=['Spades','Hearts','Clubs','Diamonds'], SY={Spades:'♠',Hearts:'♥',Clubs:'♣',Diamonds:'♦'}, RK=['Nine','Ten','Jack','Queen','King','Ace'], RS={Nine:'9',Ten:'10',Jack:'J',Queen:'Q',King:'K',Ace:'A'};
  const red=s=>s==='Hearts'||s==='Diamonds', next=s=>({Spades:'Clubs',Clubs:'Spades',Hearts:'Diamonds',Diamonds:'Hearts'})[s];
  const deck=[]; SU.forEach(s=>RK.forEach(r=>deck.push({r,s})));
  const rb=(c,t)=>c.r==='Jack'&&c.s===t, lb=(c,t)=>c.r==='Jack'&&c.s===next(t);
  const suitOf=(c,t)=>lb(c,t)?t:c.s, isT=(c,t)=>suitOf(c,t)===t, face=c=>['Jack','Queen','King','Ace'].includes(c.r);
  const val=(c,t,led)=>{ if(rb(c,t))return 1000; if(lb(c,t))return 999; const base=RK.indexOf(c.r)*4+SU.indexOf(c.s); if(isT(c,t))return 500+base; if(led&&suitOf(c,t)===led)return 200+base; return base; };
  const name=c=>`${RS[c.r]}${SY[c.s]}`, cardH=(c,t,extra='')=>`<span class="card ${red(c.s)?'red':''} ${t&&isT(c,t)?'trump':''} ${extra}">${name(c)}</span>`;
  const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=(Math.random()*(i+1))|0;[a[i],a[j]]=[a[j],a[i]];}return a;};
  root.innerHTML=`<div class="row"><label>Trump <select data-k="t">${SU.map(s=>`<option>${s}</option>`).join('')}</select></label><label>Led suit <select data-k="l"><option value="">(none)</option>${SU.map(s=>`<option>${s}</option>`).join('')}</select></label></div>
  <div class="lbl">All 24 cards, lowest → highest (Card_less with trump${''} and led suit)</div><div class="cards" data-k="ord"></div>
  <div class="lbl">Play a trick</div><div class="row"><button data-a="trick" class="pri">Deal a random trick</button></div><div class="out" data-k="tr"></div>
  <div class="lbl">Simple Player: make trump?</div><div class="row"><label>Round <select data-k="rd"><option>1</option><option>2</option></select></label><label class="tog"><input type="checkbox" data-k="dl"> Player is the dealer</label><button data-a="hand">Deal hand + upcard</button></div><div class="out" data-k="mk"></div>
  <p class="fine">Card ordering and Simple Player rules follow recent published P3 specs (suit order Spades &lt; Hearts &lt; Clubs &lt; Diamonds for ties; right bower &gt; left bower &gt; other trump). Verify against your term's spec.</p>`;
  let hand=null, up=null;
  const T=()=>root.querySelector('[data-k=t]').value, L=()=>root.querySelector('[data-k=l]').value;
  const drawOrd=()=>{ const t=T(), l=L(); root.querySelector('[data-k=ord]').innerHTML=deck.slice().sort((a,b)=>val(a,t,l)-val(b,t,l)).map(c=>cardH(c,t,(l&&!isT(c,t)&&suitOf(c,t)===l)?'led':'')).join(''); };
  const trick=()=>{ const t=T(), cs=shuffle(deck).slice(0,4), led=suitOf(cs[0],t); let w=0; cs.forEach((c,i)=>{ if(val(c,t,led)>val(cs[w],t,led)) w=i; });
    root.querySelector('[data-k=tr]').innerHTML=`<div>${cs.map((c,i)=>`<span class="seat">P${i}${i===0?' leads':''}</span> ${cardH(c,t,i===w?'win':'')}`).join(' ')}</div><div>Led suit: <b>${led}</b>${lb(cs[0],t)?' (the left bower leads trump, not its printed suit)':''}. Winner: <b>P${w}</b> with ${name(cs[w])} — ${isT(cs[w],t)?'highest trump played':'highest card of the led suit; no trump was played'}.</div>`; };
  const make=()=>{ if(!hand)return; const t0=up.s, rd=root.querySelector('[data-k=rd]').value, dealer=root.querySelector('[data-k=dl]').checked;
    let out=`<div>Hand: ${hand.map(c=>cardH(c,null)).join(' ')} · Upcard: ${cardH(up,null)}</div>`;
    if(rd==='1'){ const good=hand.filter(c=>isT(c,t0)&&face(c)); out+=`<div>Round 1 considers ${t0} (upcard suit). Trump face cards in hand (J, Q, K, A, including the left bower): ${good.map(c=>name(c)).join(', ')||'none'}.</div><div class="res">Decision: <b>${good.length>=2?'order up '+t0:'pass'}</b> (needs 2 or more).</div>`; }
    else { const t2=next(t0), good=hand.filter(c=>isT(c,t2)&&face(c)); out+=`<div>Round 2 considers ${t2}, the same-colour suit. Face/ace cards of ${t2}: ${good.map(c=>name(c)).join(', ')||'none'}.</div><div class="res">Decision: <b>${dealer?'order up '+t2+' (screw the dealer: the dealer must choose in round 2)':good.length>=1?'order up '+t2:'pass'}</b>${dealer?'':' (needs 1 or more)'}.</div>`; }
    root.querySelector('[data-k=mk]').innerHTML=out; };
  root.querySelector('[data-a=trick]').onclick=trick;
  root.querySelector('[data-a=hand]').onclick=()=>{ const d=shuffle(deck); hand=d.slice(0,5); up=d[5]; make(); };
  root.querySelectorAll('select,input').forEach(x=>x.onchange=()=>{drawOrd();make();});
  drawOrd(); trick(); root.querySelector('[data-a=hand]').click();
 }});

/* ================= P4 Text editor ================= */
sim({id:"editor", t:"P5 · TextBuffer over List<char>", group:"project", cite:"§28 Linked Lists, p.186; §29 Implementing Iterators, p.199; §29.4 Iterator Invalidation, p.209",
 blurb:"Edit text and watch the underlying list of char nodes, the cursor iterator and the row/column bookkeeping your TextBuffer must maintain.",
 mount(root){
  let D=[...'int x;\nreturn x;'], cur=0, row=1, col=0, msg='The cursor is an iterator into List<char>. It can sit at end().';
  const colAt=i=>{ let c=0; for(let j=i-1;j>=0&&D[j]!=='\n';j--) c++; return c; };
  const rowStart=()=>{ let i=cur; while(i>0&&D[i-1]!=='\n') i--; return i; };
  const rowEnd=()=>{ let i=cur; while(i<D.length&&D[i]!=='\n') i++; return i; };
  const ops={
   forward(){ if(cur===D.length){msg='forward at end(): returns false, nothing moves.';return;} if(D[cur]==='\n'){row++;col=0;} else col++; cur++; msg='forward: ++cursor; crossing a newline bumps row and resets column.'; },
   backward(){ if(cur===0){msg='backward at the beginning: returns false.';return;} cur--; if(D[cur]==='\n'){row--;col=colAt(cur);msg='backward over a newline: column must be recomputed by scanning back to the previous newline.';} else {col--;msg='backward: --cursor.';} },
   insert(ch){ D.splice(cur,0,ch); cur++; if(ch==='\n'){row++;col=0;} else col++; msg=`insert('${ch==='\n'?'\\n':ch}'): list.insert(cursor, c) adds before the cursor; the cursor keeps pointing at the same node.`; },
   remove(){ if(cur===D.length){msg='remove at end(): nothing to remove, returns false.';return;} const ch=D[cur]; D.splice(cur,1); msg=`remove: cursor = list.erase(cursor) — reassign, because erase invalidated it. Removed '${ch==='\n'?'\\n':ch}'. Row and column don't change.`; },
   home(){ const s=rowStart(); cur=s; col=0; msg='move_to_row_start.'; },
   end(){ const e=rowEnd(); col+=e-cur; cur=e; msg='move_to_row_end: cursor stops on the newline (or end()).'; },
   up(){ if(row===1){msg='up on the first row: no change.';return;} const want=col; ops.home(); ops.backward(); ops.home(); const e=rowEnd(); const n=Math.min(want,e-cur); cur+=n; col=n; msg='up: same column in the previous row, or that row\'s end if it is shorter.'; },
   down(){ const e=rowEnd(); if(e===D.length){msg='down on the last row: no change.';return;} const want=col; cur=e; ops.forward(); const e2=rowEnd(); const n=Math.min(want,e2-cur); cur+=n; col=n; msg='down: same column in the next row, or its end.'; }
  };
  root.innerHTML=`<div class="ed" tabindex="0" data-k="ed" aria-label="Editor: type, arrows, backspace"></div><div class="row"><button data-o="backward">◀</button><button data-o="forward">▶</button><button data-o="up">▲ up</button><button data-o="down">▼ down</button><button data-o="home">row start</button><button data-o="end">row end</button><button data-o="remove">delete</button><button data-o="bs">⌫ backspace</button></div>
  <div class="row"><label>Insert <input data-k="ch" maxlength="1" size="2" value="y"></label><button data-o="ins">insert</button><button data-o="nl">insert newline</button></div>
  <div class="lbl">List&lt;char&gt; nodes</div><div class="ll chars" data-k="ll"></div><div class="out" data-k="m"></div><p class="fine">Operation names follow recent published Text Editor specs; tap the text box to use your keyboard.</p>`;
  const draw=()=>{
    let t=''; D.forEach((c,i)=>{ t+= (i===cur?'<span class="caret"></span>':'') + (c==='\n'?'<span class="nl">⏎</span><br>':esc(c)); }); if(cur===D.length) t+='<span class="caret"></span>';
    root.querySelector('[data-k=ed]').innerHTML=t;
    root.querySelector('[data-k=ll]').innerHTML=D.map((c,i)=>`<div class="nd ${i===cur?'cur':''}"><div class="cv">${c==='\n'?'\\n':c===' '?'␠':esc(c)}</div></div>`).join('')+`<div class="nd ptrbox ${cur===D.length?'cur':''}">end()</div>`;
    root.querySelector('[data-k=m]').innerHTML=`row <b>${row}</b> · column <b>${col}</b> · index <b>${cur}</b> · size <b>${D.length}</b><div class="ok">${esc(msg)}</div>`;
  };
  root.querySelectorAll('[data-o]').forEach(b=>b.onclick=()=>{ const o=b.dataset.o;
    if(o==='ins'){ const c=root.querySelector('[data-k=ch]').value; if(c) ops.insert(c); }
    else if(o==='nl') ops.insert('\n');
    else if(o==='bs'){ if(cur>0){ ops.backward(); ops.remove(); msg='Backspace = backward() then remove().'; } }
    else ops[o](); draw(); });
  root.querySelector('[data-k=ed]').addEventListener('keydown',e=>{ const m={ArrowLeft:'backward',ArrowRight:'forward',ArrowUp:'up',ArrowDown:'down',Home:'home',End:'end',Delete:'remove'};
    if(m[e.key]) ops[m[e.key]](); else if(e.key==='Backspace'){ if(cur>0){ops.backward();ops.remove();} } else if(e.key==='Enter') ops.insert('\n'); else if(e.key.length===1&&!e.ctrlKey&&!e.metaKey) ops.insert(e.key); else return;
    e.preventDefault(); draw(); });
  draw();
 }});

/* ================= P5 Classifier ================= */
sim({id:"classifier", t:"P4 · Bag-of-words classifier", group:"project", cite:"§35 Maps and Pairs, p.247; §34 Binary Search Trees, p.241",
 blurb:"Train on labelled posts and classify a new one, with every log-prior and log-likelihood term shown.",
 mount(root){
  const sample=`euchre | how do i compare cards when trump is hearts
euchre | left bower suit confusion in my card class
euchre | simple player lead card strategy question
recursion | my tree height function returns the wrong value
recursion | bst insert recursion segfault on empty tree
recursion | how do i write the copy nodes helper recursively
image | energy matrix border values look wrong
image | seam carving remove seam off by one
image | rotate left produces a mirrored image`;
  root.innerHTML=`<label class="wide">Training posts (label | text) <span class="fine">— sample posts written for this demo</span><textarea data-k="tr" rows="6">${esc(sample)}</textarea></label><label class="wide">New post<input data-k="q" value="wrong value in my recursive tree function"></label><div data-k="o"></div>
  <details><summary>Formulas</summary><p>ln P(C) = ln(posts labelled C / total posts).</p><p>For each unique word w of the new post: if w appeared in a post labelled C, ln(posts with C containing w / posts with C). If w appeared only under other labels: ln(posts containing w / total). If never seen: ln(1 / total).</p><p>Score = ln P(C) + Σ terms; highest wins, ties go alphabetically. Unique words only. <span class="fine">From recent published classifier specs.</span></p></details>`;
  const go=()=>{
    const posts=root.querySelector('[data-k=tr]').value.split('\n').map(l=>l.split('|')).filter(p=>p.length===2&&p[0].trim()).map(([l,t])=>({l:l.trim(),w:new Set(t.trim().toLowerCase().split(/\s+/).filter(Boolean))}));
    const N=posts.length, o=root.querySelector('[data-k=o]'); if(!N){o.innerHTML='<div class="bad">Add training posts.</div>';return;}
    const labels=[...new Set(posts.map(p=>p.l))].sort(), nC={}, nW={}, nCW={};
    posts.forEach(p=>{ nC[p.l]=(nC[p.l]||0)+1; p.w.forEach(w=>{ nW[w]=(nW[w]||0)+1; const k=p.l+'\u0000'+w; nCW[k]=(nCW[k]||0)+1; }); });
    const q=[...new Set(root.querySelector('[data-k=q]').value.toLowerCase().split(/\s+/).filter(Boolean))];
    const res=labels.map(C=>{ const prior=Math.log(nC[C]/N); const terms=q.map(w=>{ const c=nCW[C+'\u0000'+w]; if(c) return [w,Math.log(c/nC[C]),`${c}/${nC[C]} ${C} posts`]; if(nW[w]) return [w,Math.log(nW[w]/N),`seen elsewhere: ${nW[w]}/${N}`]; return [w,Math.log(1/N),`never seen: 1/${N}`]; }); return {C,prior,terms,score:prior+terms.reduce((a,t)=>a+t[1],0)}; });
    let best=res[0]; res.forEach(r=>{ if(r.score>best.score) best=r; });
    o.innerHTML=`<div class="out big">Prediction: <b>${esc(best.C)}</b> · log-probability ${best.score.toFixed(3)} <span class="muted">(${N} posts, ${Object.keys(nW).length} distinct words)</span></div><div class="cls">`+res.map(r=>`<div class="clc ${r===best?'win':''}"><div><b>${esc(r.C)}</b> score ${r.score.toFixed(3)}</div><div class="fine">ln P(${esc(r.C)}) = ln(${nC[r.C]}/${N}) = ${r.prior.toFixed(3)}</div>${r.terms.map(t=>`<div class="term"><span>${esc(t[0])}</span><span>${t[1].toFixed(3)}</span><span class="fine">${esc(t[2])}</span></div>`).join('')}</div>`).join('')+'</div>';
  };
  root.querySelectorAll('textarea,input').forEach(x=>x.oninput=go); go();
 }});

{
const TOPICS={basics:"Foundations",pointers:"Pointers & arrays",cstr:"C-strings",adt:"ADTs & classes",oop:"Inheritance & polymorphism",templates:"Templates & operators",memory:"Dynamic memory & Big Three",lists:"Lists & iterators",functors:"Functors & comparators",recursion:"Recursion",trees:"Trees & BSTs",maps:"Maps",exceptions:"Exceptions"};
const simById=id=>SIMS.find(s=>s.id===id), probById=id=>PROBS.find(p=>p.id===id);
const $=s=>document.querySelector(s);
const simLink=id=>{const s=simById(id);return s?`<a class="chip sim" href="#sim-${id}">▶ ${esc(s.t)}</a>`:'';};
const probLink=id=>{const p=probById(id);return p?`<a class="chip prob" href="#solve-${id}">${esc(p.t)}</a>`:'';};
const allConcepts=PHASES.flatMap(ph=>ph.concepts.map((c,i)=>ph.id+'-'+i));
const lecRec=n=>{ try{ return JSON.parse(store.get('lec.'+n)||'null'); }catch(e){ return null; } };
const fmtT=s=>{ s=Math.max(0,Math.round(s)); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); };
let cleanup=[];
const onLeave=f=>cleanup.push(f);

function progress(){
  const c=allConcepts.filter(k=>store.get('c.'+k)).length, p=PROBS.filter(x=>store.get('p.'+x.id)==='solved').length, d=DRILLS.filter(x=>store.get('d.'+x.id)==='1').length, l=LECTURES.filter(L=>{const r=lecRec(L.n);return r&&r.best&&r.best.pct>=80;}).length;
  return [[l,LECTURES.length,'lecture sets at 80%+'],[p,PROBS.length,'problems accepted'],[c,allConcepts.length,'concepts understood'],[d,DRILLS.length,'drills correct']];
}
function meters(){ return progress().map(([a,b,l])=>`<div class="meter"><div class="mt"><b>${a}</b> / ${b} ${l}</div><div class="bt"><div class="bf" style="width:${b?a/b*100:0}%"></div></div></div>`).join(''); }

/* ---------- Views ---------- */
const V={};
V.home=()=>`
<section class="band hero"><div class="hero-t"><h1>EECS 280, from the machine up</h1><p class="lede">A full route through the course: graded, timed exercise sets for Lectures 1–12 built from your slides, ${PROBS.length} LeetCode-style problems you write and run here with a real C++ compiler, ${SIMS.length} simulators, a roadmap, and guides for all six projects.</p>
<div class="row"><a class="btn pri" href="#lectures">Lecture exercises</a><a class="btn" href="#practice">Practice problems</a><a class="btn" href="#roadmap">Roadmap</a></div><div class="meters">${meters()}</div></div>
<div class="hero-p" aria-hidden="true">${HERO_SVG}</div></section>
<section class="band"><h2>Sources</h2><ol class="src">
<li><b>Your lecture slides, Lectures 1–12</b> (12 uploaded PDFs, e.g. “Lecture 04 - Machine Model Part 1”). Every lecture question cites the slide it comes from.<div class="fine">Uploaded directly; no Google Drive copies were found to link to.</div></li>
<li><b>Programming and Data Structures, Release 0.3</b> — Amir Kamil, dated Sep 04, 2026 (309 pages), your uploaded <code>eecs280notes.pdf</code>. Roadmap, simulators and problems cite it by section and printed page number (PDF page − 5).<div class="fine">Uploaded directly; no Google Drive copy was found to link to.</div></li>
<li><a href="https://eecs280staff.github.io/eecs280.org/syllabus.html">EECS 280 syllabus, eecs280.org</a> — general course information.<div class="fine">The six-project lineup and weights come from your Lecture 1 slides (slides 7 and 15). Step-by-step project details follow recent published specs and are marked to verify against yours.</div></li></ol>
<p class="fine">Material marked “Beyond the notes” is optional context. Programs are compiled and run by your Mac's own clang++.</p></section>
<section class="band alt"><h2>How to use it</h2><div class="howto">
<div><h3>1 · After each lecture</h3><p>Do its exercise set in Practice mode (check as you go, read every explanation), then retake it as a Timed test until you score 80%+.</p></div>
<div><h3>2 · Write real code</h3><p>Every lecture set ends with coding tasks, and each practice problem opens in an editor. Run tests compiles with the course flags and grades your code.</p></div>
<div><h3>3 · See the machine</h3><p>When an idea won't stick, open its simulator and step through frames, pointers, heap blocks and nodes.</p></div>
<div><h3>4 · Ship the projects</h3><p>Follow the project guides in order and use their simulators to hand-check expected output.</p></div></div></section>`;

V.lectures=()=>`<section class="band"><h1>Lecture exercises</h1><p class="lede">One exercise set per lecture, rebuilt from the exercises and examples on your slides. Each mixes concept questions, predict-the-output, find-the-bug and code you write and run here.</p>
<div class="howto two-modes"><div><h3>Practice mode</h3><p>Stopwatch. Check each answer as you go and read why.</p></div><div><h3>Timed test</h3><p>Countdown. Answers and explanations appear only after you submit; your code is graded automatically.</p></div></div>
<div class="lgrid">${LECTURES.map(L=>{const r=lecRec(L.n); const pts=L.items.reduce((a,it)=>a+itemPts(it),0); const nc=L.items.filter(i=>i.t==='code').length; return `<a class="lcard" href="#lec-${L.n}"><div class="lnum">${L.n}</div><div><h3>${esc(L.title)}</h3><p>${esc(L.topics)}</p><div class="muted">${L.items.length} questions · ${nc} coding · ${pts} pts · ${L.minutes} min</div>${store.get('sess.'+L.n)?'<div class="best warn">⏸ Paused · tap to resume</div>':''}${r&&r.best?`<div class="best ${r.best.pct>=80?'ok':''}">Best ${r.best.pct}% · ${fmtT(r.best.time)} · ${r.best.mode==='test'?'timed':'practice'}</div>`:'<div class="best">Not attempted</div>'}</div></a>`;}).join('')}</div></section>`;

V.roadmap=()=>`<section class="band"><h1>Roadmap</h1><p class="lede">Six phases that follow the notes' parts, with the lecture sets and projects that belong to each.</p>
<details class="wk"><summary>16-week plan</summary><table class="stack"><thead><tr><th>Week</th><th>Topics</th><th>Phase</th><th>Project work</th></tr></thead><tbody>${WEEKS.map(w=>`<tr>${w.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>
<nav class="scroll jump">${PHASES.map(p=>`<a href="#roadmap" data-jump="${p.id}">${p.n} · ${esc(p.t)}</a>`).join('')}</nav></section>
${PHASES.map(ph=>`<section class="band phase" id="${ph.id}"><div class="ph-h"><div class="ph-n">${ph.n}</div><div><h2>${esc(ph.t)}</h2><div class="muted">${esc(ph.weeks)}</div><p><b>Goal:</b> ${esc(ph.goal)}</p></div></div>
<div class="cgrid">${ph.concepts.map((c,i)=>{const k=ph.id+'-'+i;return `<article class="concept"><label class="done"><input type="checkbox" data-ck="${k}" ${store.get('c.'+k)?'checked':''}> <h3>${esc(c.t)}</h3></label>
<p>${esc(c.what)}</p><div class="deep"><b>Beneath the syntax.</b> ${esc(c.deep)}</div>${c.java?`<div class="java"><b>From Java.</b> ${esc(c.java)}</div>`:''}${c.trap?`<div class="trap"><b>Trap.</b> ${esc(c.trap)}</div>`:''}
<div class="chips">${c.sims.map(simLink).join('')}${c.probs.map(probLink).join('')}</div><div class="cite">Source: Kamil notes ${esc(c.c)}</div></article>`;}).join('')}</div></section>`).join('')}`;

V.beneath=()=>`<section class="band"><h1>Beneath the syntax</h1><p class="lede">The mental model that makes C++ predictable: where objects live, when they die, and which translator sees what.</p>
<h2>Java → C++ in ten rows</h2><table class="stack jt"><thead><tr><th>Idea</th><th>Java</th><th>C++</th><th>Source</th></tr></thead><tbody>${JAVA_TABLE.map(r=>`<tr><td><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td class="fine">${esc(r[3])}</td></tr>`).join('')}</tbody></table></section>
<section class="band alt"><div class="dgrid">${DEEP.map(d=>`<article class="dcard"><h3>${esc(d.t)}</h3>${d.body}<div class="cite">${/^Beyond/.test(d.c)?esc(d.c):'Source: Kamil notes '+esc(d.c)}</div></article>`).join('')}</div></section>`;

V.sims=()=>`<section class="band"><h1>Simulators</h1><p class="lede">${SIMS.filter(s=>s.group==='concept').length} concept labs and ${SIMS.filter(s=>s.group==='project').length} project labs.</p>
<h2>Concepts</h2><div class="sgrid">${SIMS.filter(s=>s.group==='concept').map(card).join('')}</div><h2>Projects</h2><div class="sgrid">${SIMS.filter(s=>s.group==='project').map(card).join('')}</div></section>`;
function card(s){ return `<a class="scard" href="#sim-${s.id}"><h3>${esc(s.t)}</h3><p>${esc(s.blurb)}</p><div class="cite">${esc(s.cite)}</div></a>`; }

V.projects=()=>`<section class="band"><h1>Projects</h1><p class="lede">Six projects, 44% of the grade together. A build order for each, the traps that cost autograder points, and a simulator to hand-check results.</p><p class="fine">Lineup, concepts and weights: your Lecture 1 slides (7 and 15). All deadlines 8pm; 3 submissions a day, best one graded. Step details follow recent published specs — your term's spec wins.</p></section>
${PROJECTS.map(p=>`<section class="band proj" id="${p.id}"><h2>${esc(p.t)}</h2><div class="muted">${esc(p.concepts)} · ${esc(p.weight)}</div>
<div class="two pj"><ol class="steps">${p.steps.map((s,i)=>`<li><label class="done"><input type="checkbox" data-pk="${p.id}-${i}" ${store.get('s.'+p.id+'-'+i)?'checked':''}> <b>${esc(s[0])}</b></label><p>${esc(s[1])}</p></li>`).join('')}</ol>
<div><div class="trap"><b>Where points are lost</b><ul>${p.pitfalls.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div><div class="chips">${simLink(p.sim)}${p.probs.map(probLink).join('')}</div><div class="cite">Sources: ${esc(p.cites)}</div></div></div></section>`).join('')}`;

V.practice=()=>`<section class="band"><h1>Practice problems</h1><p class="lede">${PROBS.length} problems in LeetCode style. Open one to write your solution in the editor; Run tests compiles it on this Mac with the course flags and checks it against the tests. Every reference solution was compiled and checked with g++ and sanitizers.</p>
<div class="filters"><div class="chips" data-f="topic"><button class="chip on" data-v="">All topics</button>${Object.entries(TOPICS).map(([k,v])=>`<button class="chip" data-v="${k}">${esc(v)}</button>`).join('')}</div><div class="chips" data-f="diff"><button class="chip on" data-v="">Any level</button><button class="chip" data-v="Easy">Easy</button><button class="chip" data-v="Medium">Medium</button><button class="chip" data-v="Hard">Hard</button></div><label class="search"><input type="search" placeholder="Search problems" data-k="q"></label></div>
<div class="out" data-k="pstat"></div><table class="ptable"><thead><tr><th>Status</th><th>Problem</th><th>Topic</th><th>Level</th></tr></thead><tbody data-k="plist"></tbody></table></section>
<section class="band alt" id="drills"><h2>Predict the result</h2><p>Read the program, choose what happens. Answers came from compiling and running each one (undefined behavior confirmed with sanitizers). After answering, open any of them in the Playground to experiment.</p><div class="out" data-k="dscore"></div><div class="dlist">${DRILLS.map(drill).join('')}</div>
<p><a class="chip sim" href="#sim-constjudge">▶ More: Be the compiler — const rules</a></p></section>`;
function drill(d){ const st=store.get('d.'+d.id); return `<article class="drill" id="drill-${d.id}" data-d="${d.id}"><div class="dh"><div class="muted">${esc(TOPICS[d.topic]||d.topic)} · ${d.kind==='compile'?'does it compile?':d.kind==='ub'?'defined or not?':'what prints?'}</div>${FLAG.btn('drill-'+d.id)}</div><pre class="cb"><code>${esc(d.code)}</code></pre><div class="opts">${d.choices.map(c=>`<button data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div><div class="ans">${st?answerText(d,st==='1'):''}</div><div class="cite">Source: Kamil notes ${esc(d.cite)}</div></article>`; }
function answerText(d,right){ return `<span class="${right?'ok':'bad'}">${right?'Correct.':'Answer: '+esc(d.display_ans||d.ans)+'.'}</span> ${esc(d.why)} <button class="mini" data-play="${d.id}">Open in Playground</button>`; }

V.playground=()=>`<section class="band"><h1>Playground</h1><p class="lede">Write any C++17 program and run it here. Type input for cin below the editor. Leaks, bad memory access and undefined behavior such as signed overflow are reported with the line number.</p><div class="pgws"></div>
<details class="lim"><summary>How your program runs</summary><ul><li>Compiled by your Mac's clang++ with -std=c++17 -Wall -pedantic, AddressSanitizer and UndefinedBehaviorSanitizer. Graded problems also use -Werror, like the course; here warnings are shown but don't stop the program.</li><li>Exceptions work. The program runs in a temporary folder that is deleted afterwards, without command-line arguments.</li><li>It runs as you, with no sandbox, so only run code you trust.</li><li>Programs stop after 6 seconds, 2 MB of output or 512 MB of memory from new.</li></ul></details></section>`;

/* ---------- Router ---------- */
const views=['home','lectures','roadmap','beneath','sims','projects','practice','playground','review'];
function route(){
  cleanup.forEach(f=>{try{f();}catch(e){}}); cleanup=[];
  let h=(location.hash||'#home').slice(1), target=null;
  if(h.startsWith('sim-')){ const s=simById(h.slice(4)); if(s){ showSim(s); return; } h='sims'; }
  if(h.startsWith('solve-')){ const p=probById(h.slice(6)); if(p){ showSolve(p); return; } h='practice'; }
  if(h.startsWith('prob-')){ const p=probById(h.slice(5)); if(p){ location.replace('#solve-'+p.id); return; } }
  if(h.startsWith('lec-')){ const m=/^lec-([^/]+)(?:\/q-(\d+))?$/.exec(h); const L=m&&LECTURES.find(x=>String(x.n)===m[1]); if(L){ showLecture(L,m[2]!=null?+m[2]:null); return; } h='lectures'; }
  if(h.startsWith('drill-')){ target=h; h='practice'; }
  if(/^p[1-6]$/.test(h)){ target=h; h='projects'; }
  if(/^ph[0-5]$/.test(h)){ target=h; h='roadmap'; }
  if(h==='drills'){ target='drills'; h='practice'; }
  if(!views.includes(h)) h='home';
  $('#main').innerHTML=V[h](); nav(h); bind(h);
  if(target){ const el=document.getElementById(target); if(el) el.scrollIntoView(); } else window.scrollTo(0,0);
}
function nav(h){ document.querySelectorAll('.nav a').forEach(a=>a.classList.toggle('on',a.getAttribute('href')==='#'+h)); }
function showSim(s){
  const i=SIMS.indexOf(s), pv=SIMS[i-1], nx=SIMS[i+1];
  $('#main').innerHTML=`<section class="band simv"><a href="#sims" class="back">← All simulators</a><h1>${esc(s.t)}</h1><p class="lede">${esc(s.blurb)}</p><div class="simbox" id="simroot"></div><div class="cite">Source: Kamil notes ${esc(s.cite)}</div><div class="row pn">${pv?`<a class="btn" href="#sim-${pv.id}">← ${esc(pv.t)}</a>`:''}${nx?`<a class="btn" href="#sim-${nx.id}">${esc(nx.t)} →</a>`:''}</div></section>`;
  nav('sims'); window.scrollTo(0,0);
  try{ s.mount(document.getElementById('simroot')); }catch(e){ document.getElementById('simroot').innerHTML='<div class="bad">This simulator hit an error: '+esc(e.message)+'</div>'; }
}
function bind(h){
  document.querySelectorAll('[data-ck]').forEach(c=>c.onchange=()=>store.set('c.'+c.dataset.ck,c.checked?'1':null));
  document.querySelectorAll('[data-pk]').forEach(c=>c.onchange=()=>store.set('s.'+c.dataset.pk,c.checked?'1':null));
  document.querySelectorAll('[data-jump]').forEach(a=>a.onclick=e=>{e.preventDefault(); document.getElementById(a.dataset.jump).scrollIntoView({behavior:'smooth'});});
  if(h==='practice') bindPractice();
  if(h==='review') bindReview();
  FLAG.badge();
  if(h==='playground'){ const ws=makeWorkspace($('.pgws'),{key:'playground',starter:PLAY_START,graded:false,stdinBox:true}); onLeave(ws.destroy); }
}
const PLAY_START='#include <iostream>\n#include <string>\nusing namespace std;\n\nint main() {\n  string name;\n  cout << "What is your name? ";\n  cin >> name;\n  cout << "Hello, " << name << "!" << endl;\n\n  int *p = new int(42);\n  cout << "*p = " << *p << " at " << p << endl;\n  delete p;   // remove this line to see the leak report\n}\n';

/* ---------- Practice list + drills ---------- */
function bindPractice(){
  const f={topic:'',diff:'',q:''};
  const list=$('[data-k=plist]');
  const draw=()=>{ const items=PROBS.filter(p=>(!f.topic||p.topic===f.topic)&&(!f.diff||p.diff===f.diff)&&(!f.q||(p.t+' '+p.prompt).toLowerCase().includes(f.q)));
    list.innerHTML=items.length?items.map(p=>{const st=store.get('p.'+p.id)||''; const dr=store.get('code.prob-'+p.id);
      return `<tr><td>${st==='solved'?'<span class="ok">✓ Accepted</span>':dr?'<span class="muted">Draft</span>':''}${FLAG.on('prob-'+p.id)?' <span class="warn" title="Flagged">⚑</span>':''}</td><td><a href="#solve-${p.id}"><b>${esc(p.t)}</b></a></td><td class="muted">${esc(TOPICS[p.topic])}</td><td><span class="pill ${p.diff}">${p.diff}</span></td></tr>`;}).join(''):'<tr><td colspan="4" class="muted">No problems match these filters.</td></tr>';
    const n=PROBS.filter(p=>store.get('p.'+p.id)==='solved').length; $('[data-k=pstat]').innerHTML=`Accepted <b>${n}</b> of ${PROBS.length}`; };
  document.querySelectorAll('[data-f]').forEach(g=>g.querySelectorAll('button').forEach(b=>b.onclick=()=>{ g.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); f[g.dataset.f]=b.dataset.v; draw(); }));
  $('[data-k=q]').oninput=e=>{f.q=e.target.value.toLowerCase().trim();draw();};
  draw();
  const score=()=>{ const n=DRILLS.filter(d=>store.get('d.'+d.id)).length, r=DRILLS.filter(d=>store.get('d.'+d.id)==='1').length; $('[data-k=dscore]').innerHTML=`Answered ${n} of ${DRILLS.length} · correct ${r}${n?` <button class="mini" data-k="dreset">Reset drills</button>`:''}`; const b=$('[data-k=dreset]'); if(b) b.onclick=()=>{ DRILLS.forEach(d=>store.set('d.'+d.id,null)); route(); }; };
  const bindPlay=()=>document.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>{ const d=DRILLS.find(x=>x.id===b.dataset.play); store.set('code.playground',d.code); location.hash='#playground'; });
  document.querySelectorAll('.drill').forEach(el=>{ const d=DRILLS.find(x=>x.id===el.dataset.d); el.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{ if(store.get('d.'+d.id))return; const right=b.dataset.c===(d.display_ans||d.ans); store.set('d.'+d.id,right?'1':'0'); b.classList.add(right?'right':'wrong'); el.querySelector('.ans').innerHTML=answerText(d,right); bindPlay(); score(); }); });
  bindPlay(); score();
  document.querySelectorAll('.drill').forEach(el=>{ const d=DRILLS.find(x=>x.id===el.dataset.d); if(!d) return;
    ASK.mount(el,'drill-'+d.id,()=>{ const st=store.get('d.'+d.id); const kind=d.kind==='compile'?'Does this compile?':d.kind==='ub'?'Is this defined behavior or undefined behavior?':'What does this program print?';
      return `Type: "Predict the result" drill (${kind})\nTopic: ${TOPICS[d.topic]||d.topic}\nProgram:\n${d.code}\nChoices: ${d.choices.join(' | ')}\nCorrect answer: ${d.display_ans||d.ans}\nExplanation from the answer key: ${d.why}\nStudent status: ${st?(st==='1'?'answered correctly':'answered incorrectly')+' (answer HAS been revealed)':'not answered yet (answer NOT revealed)'}`; },
      ['Explain why','Give me a hint','Walk through it line by line','What if I changed it?']); });
}

/* ---------- Solve a problem ---------- */
function showSolve(p){
  const i=PROBS.indexOf(p), pv=PROBS[i-1], nx=PROBS[i+1]; const solved=store.get('p.'+p.id)==='solved';
  $('#main').innerHTML=`<section class="band solve"><a href="#practice" class="back">← All problems</a>
  <div class="sh"><h1>${esc(p.t)}</h1><span class="pill ${p.diff}">${p.diff}</span><span class="muted">${esc(TOPICS[p.topic])}</span><span class="pill st" data-k="st">${solved?'✓ Accepted':'Not solved yet'}</span>${FLAG.btn('prob-'+p.id)}</div>
  <div class="sgrid2"><div class="pdesc"><p>${esc(p.prompt)}</p><div class="lbl">Examples</div><pre class="cb"><code>${esc(p.ex)}</code></pre>
  <div class="hints">${p.hints.map((h,k)=>`<details><summary>Hint ${k+1}</summary><p>${esc(h)}</p></details>`).join('')}</div>
  <details><summary>Tests your code must pass</summary><pre class="cb"><code>${esc(p.test)}</code></pre><p class="fine">Each assert becomes a check that reports pass/fail and keeps going. Your code is placed first, then the tests.</p></details>
  <details class="sol"><summary>Reference solution (try first!)</summary><pre class="cb"><code>${esc(p.sol)}</code></pre></details>
  <div class="deep"><b>Beneath the syntax.</b> ${esc(p.why)}</div><div class="cite">Source: Kamil notes ${esc(p.cite)}</div></div>
  <div class="pws"></div></div>
  <div class="row pn">${pv?`<a class="btn" href="#solve-${pv.id}">← ${esc(pv.t)}</a>`:''}${nx?`<a class="btn" href="#solve-${nx.id}">${esc(nx.t)} →</a>`:''}</div></section>`;
  nav('practice'); window.scrollTo(0,0);
  const ws=makeWorkspace($('.pws'),{key:'prob-'+p.id,starter:p.starter,test:p.test,graded:true,onResult:v=>{ if(v.verdict==='Accepted'){ store.set('p.'+p.id,'solved'); const s=$('[data-k=st]'); if(s) s.textContent='✓ Accepted'; } }});
  onLeave(ws.destroy);
  ASK.mount($('.pdesc'),'prob-'+p.id,()=>`Type: LeetCode-style coding problem (${p.diff}), topic ${TOPICS[p.topic]}\nTitle: ${p.t}\nPrompt: ${p.prompt}\nExamples:\n${p.ex}\nHints shown on the page: ${p.hints.join(' / ')}\nTests the code must pass:\n${p.test}\nReference solution (the student may not have looked; treat as NOT revealed unless they ask for it):\n${p.sol}\nConcept note: ${p.why}\n\nStudent's current code:\n${ws.code}\n\nLast test run: ${ASK.verdictText(ws.last)}`,
    ['Give me a hint','Why is my code failing?','Review my code','Explain the concept']);
}

/* ---------- Lecture exercise sets ---------- */
function itemPts(it){ return it.t==='code'?(it.pts||3):(it.t==='fill'&&it.blanks.length>=4?2:1); }
const norm=(s,mode)=>{ s=String(s==null?'':s).trim(); if(mode==='code') return s.replace(/\s+/g,'').replace(/;$/,'').toLowerCase(); s=s.replace(/\s+/g,' '); if(mode==='text') return s.toLowerCase().replace(/\.$/,''); return s; };
function gradeItem(it,a,codeV){
  if(it.t==='mc') return {f:a===it.ans?1:0};
  if(it.t==='multi'||it.t==='lines'){ const sel=new Set(a||[]), ans=new Set(it.ans); let hit=0,wrong=0; sel.forEach(x=>ans.has(x)?hit++:wrong++); return {f:Math.max(0,(hit-wrong)/ans.size), hit, wrong}; }
  if(it.t==='fill'){ const per=it.blanks.map((b,k)=>b.a.some(x=>norm(x,it.mode)===norm((a||[])[k],it.mode)&&norm((a||[])[k],it.mode)!=='')); return {f:per.filter(Boolean).length/per.length, per}; }
  if(it.t==='code'){ if(!codeV||!codeV.compiled||!codeV.total) return {f:0,v:codeV}; let f=codeV.pass/codeV.total; if(codeV.mem||codeV.verdict==='Runtime error'||codeV.verdict==='Assertion failed'||codeV.verdict==='Time limit exceeded'||codeV.verdict==='Output limit exceeded') f=Math.min(f,0.5); return {f,v:codeV}; }
  return {f:0};
}
function renderItem(it,k,L){
  const id=`q${L.n}-${k}`;
  let body='';
  if(it.code&&it.t!=='lines') body+=`<pre class="cb"><code>${esc(it.code)}</code></pre>`;
  if(it.t==='mc'||it.t==='multi'){ const ty=it.t==='mc'?'radio':'checkbox'; body+=`<div class="qopts">${it.opts.map((o,j)=>`<label class="qo"><input type="${ty}" name="${id}" value="${j}"><span>${esc(o)}</span></label>`).join('')}</div>${it.t==='multi'?'<div class="fine">Select all that apply.</div>':''}`; }
  if(it.t==='lines'){ body+=`<ol class="code pick">${it.code.split('\n').map((l,j)=>`<li><button type="button" class="ln" data-l="${j+1}" aria-pressed="false"><code>${esc(l)||' '}</code></button></li>`).join('')}</ol><div class="fine">Tap a line to mark it; tap again to unmark.</div>`; }
  if(it.t==='fill'){ body+=`<div class="blanks">${it.blanks.map((b,j)=>`<label class="blank"><span>${esc(b.l)}</span><input type="text" data-b="${j}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>`).join('')}</div>`; }
  if(it.t==='code'){ body+=`<div class="lws" data-ws="${k}"></div>`; }
  return `<li class="qi${FLAG.on(`lec${L.n}-${k}`)?' flagged':''}" id="${id}" data-k="${k}"><div class="qh"><span class="qtype">${({mc:'Choose one',multi:'Choose all that apply',fill:'Fill in',lines:'Find the bug',code:'Write code'})[it.t]}</span><span class="qhr"><span class="muted">${itemPts(it)} pt${itemPts(it)>1?'s':''}</span>${FLAG.btn(`lec${L.n}-${k}`)}</span></div><p class="qq">${esc(it.q)}</p>${body}
  <div class="row qctl"><button class="chk">Check</button><button class="show">Show answer</button></div><div class="fb" aria-live="polite"></div><div class="cite">Source: your slides — Lecture ${L.n}, ${esc(it.s)}</div></li>`;
}
function readAnswer(li,it){
  if(it.t==='mc'){ const c=li.querySelector('input:checked'); return c?+c.value:null; }
  if(it.t==='multi') return [...li.querySelectorAll('input:checked')].map(c=>+c.value);
  if(it.t==='lines') return [...li.querySelectorAll('.ln.sel')].map(b=>+b.dataset.l);
  if(it.t==='fill') return [...li.querySelectorAll('[data-b]')].map(i=>i.value);
  return null;
}
function feedback(li,it,g,reveal){
  const fb=li.querySelector('.fb'); const pct=Math.round(g.f*100);
  let h=`<div class="verdict ${g.f>=1?'ok':g.f>0?'warn':'bad'}"><b>${g.f>=1?'Correct':g.f>0?'Partly right ('+pct+'%)':'Not quite'}</b></div>`;
  if(it.t==='mc'||it.t==='multi'){ li.querySelectorAll('.qo').forEach((o,j)=>{ const isA=it.t==='mc'?j===it.ans:it.ans.includes(j); o.classList.toggle('isans',reveal&&isA); o.classList.toggle('wrongpick',o.querySelector('input').checked&&!isA); }); if(reveal) h+=`<p>Answer: ${it.t==='mc'?esc(it.opts[it.ans]):it.ans.map(j=>esc(it.opts[j])).join(' · ')}</p>`; }
  if(it.t==='lines'){ li.querySelectorAll('.ln').forEach(b=>{ const isA=it.ans.includes(+b.dataset.l); b.classList.toggle('isans',reveal&&isA); b.classList.toggle('wrongpick',b.classList.contains('sel')&&!isA); }); if(reveal) h+=`<p>Buggy lines: ${it.ans.join(', ')}</p>`; }
  if(it.t==='fill'){ li.querySelectorAll('[data-b]').forEach((inp,j)=>{ inp.classList.toggle('good',!!(g.per&&g.per[j])); inp.classList.toggle('badin',!(g.per&&g.per[j])); }); if(reveal) h+=`<ul class="fans">${it.blanks.map((b,j)=>`<li>${esc(b.l)}: <code>${esc(b.a[0])}</code>${g.per&&g.per[j]?' ✓':''}</li>`).join('')}</ul>`; }
  if(it.t==='code'&&g.v) h=`<div class="verdict ${g.f>=1?'ok':g.f>0?'warn':'bad'}"><b>${g.f>=1?'All checks pass':g.v.compiled?Math.round(g.f*itemPts(it)*10)/10+' / '+itemPts(it)+' pts':'Did not compile: 0 pts'}</b></div>`;
  if(it.t==='code'&&!g.v) h=`<div class="verdict bad"><b>Not run: 0 pts</b></div>`;
  if(reveal) h+=`<p class="ex"><b>Why.</b> ${esc(it.ex)}</p>${it.t==='code'?`<details><summary>Reference solution</summary><pre class="cb"><code>${esc(it.sol)}</code></pre></details>`:''}`;
  fb.innerHTML=h;
}
function lecCtx(L,it,k,li,S){
  const kinds={mc:'multiple choice (one answer)',multi:'multiple choice (select all that apply)',fill:'fill in the blanks',lines:'find the buggy line(s) in the code',code:'write code that passes tests'};
  const revealed=S.done||!!li.querySelector('.fb').innerHTML.trim();
  let s=`Lecture ${L.n}: ${L.title} (slides: ${it.s})\nQuestion ${k+1}, type: ${kinds[it.t]}\nQuestion: ${it.q}\n`;
  if(it.code) s+=`Code:\n${it.t==='lines'?it.code.split('\n').map((l,j)=>(j+1)+': '+l).join('\n'):it.code}\n`;
  const a=readAnswer(li,it);
  if(it.t==='mc'||it.t==='multi'){ s+=`Options:\n${it.opts.map((o,j)=>`  ${String.fromCharCode(65+j)}. ${o}`).join('\n')}\n`;
    const L2=j=>String.fromCharCode(65+j)+'. '+it.opts[j];
    s+=`Correct: ${it.t==='mc'?L2(it.ans):it.ans.map(L2).join(' ; ')}\nStudent picked: ${it.t==='mc'?(a==null?'nothing yet':L2(a)):(a.length?a.map(L2).join(' ; '):'nothing yet')}\n`; }
  if(it.t==='lines') s+=`Correct buggy line(s): ${it.ans.join(', ')}\nStudent marked: ${a.length?a.join(', '):'nothing yet'}\n`;
  if(it.t==='fill') s+=it.blanks.map((b,j)=>`Blank "${b.l}": accepted ${b.a.join(' or ')}; student wrote "${a[j]||''}"`).join('\n')+'\n';
  if(it.t==='code') s+=`Starter:\n${it.starter}\nTests:\n${it.test}\nReference solution:\n${it.sol}\nStudent's current code:\n${S.ws[k]?S.ws[k].code:''}\nLast run: ${ASK.verdictText(S.codeV[k])}\n`;
  s+=`Explanation from the answer key: ${it.ex}\nAnswer revealed to the student: ${revealed?'YES':'NO'}`;
  return s;
}
function showLecture(L,focusK){
  const rec=lecRec(L.n); const total=L.items.reduce((a,it)=>a+itemPts(it),0);
  let sess=null; try{ sess=JSON.parse(store.get('sess.'+L.n)||'null'); }catch(e){}
  const sessDesc=s=>{ const n=Object.keys(s.a||{}).length; return `${s.mode==='test'?'Timed test':'Practice'} · ${n} of ${L.items.length} touched · ${s.mode==='test'?fmtT(Math.max(0,L.minutes*60-s.el))+' left':fmtT(s.el)+' elapsed'}${s.at?' · paused '+new Date(s.at).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):''}`; };
  $('#main').innerHTML=`<section class="band lecv"><a href="#lectures" class="back">← All lectures</a><h1>Lecture ${L.n} · ${esc(L.title)}</h1><p class="lede">${esc(L.topics)}</p>
  <div class="fine">Built from your slides: ${esc(L.file)}. Every answer that a compiler can confirm was checked with g++.</div>
  ${sess?`<div class="resumebox" data-k="resumebox"><div><b>⏸ Paused session</b><br><span class="muted">${esc(sessDesc(sess))}</span></div><div class="row" style="margin:0"><button class="pri" data-k="resume">Resume</button><button data-k="discard">Start over</button></div></div>`:''}
  <div class="startbox" ${sess?'hidden':''}><div class="mopts"><label class="mo"><input type="radio" name="mode" value="practice" checked><span><b>Practice</b><br>Stopwatch · check each answer · explanations as you go</span></label><label class="mo"><input type="radio" name="mode" value="test"><span><b>Timed test · ${L.minutes} min</b><br>Countdown · graded when you submit or time runs out</span></label></div>
  <div class="row"><button class="pri" data-k="start">Start · ${L.items.length} questions · ${total} pts</button>${rec&&rec.best?`<span class="muted">Best: ${rec.best.pct}% in ${fmtT(rec.best.time)} (${rec.best.mode==='test'?'timed':'practice'}) · attempts ${rec.n||1}</span>`:''}</div><p class="fine">You can pause any time and pick up later.</p></div>
  <div class="tbar" hidden><span data-k="mode"></span><b data-k="clock">0:00</b><span data-k="ans"></span><button data-k="pause">⏸ Pause</button><button class="pri" data-k="submit" style="margin-left:0">Submit for grade</button></div>
  <div class="pausebox" data-k="pausebox" hidden><h2>Paused</h2><p class="muted" data-k="pausemsg"></p><div class="row" style="justify-content:center"><button class="pri" data-k="unpause">▶ Resume</button><a class="btn" href="#review">Go to Review</a></div></div>
  <ol class="qlist" hidden>${L.items.map((it,k)=>renderItem(it,k,L)).join('')}</ol><div class="result" data-k="result"></div></section>`;
  nav('lectures'); window.scrollTo(0,0);
  const S={mode:'practice',t0:0,acc:0,running:false,started:false,timer:null,done:false,ws:{},codeV:{},rv:new Set(),ticks:0};
  const qlist=$('.qlist'), tbar=$('.tbar'), clock=$('[data-k=clock]'), pbox=$('[data-k=pausebox]');
  const elapsed=()=>S.acc+(S.running?(Date.now()-S.t0)/1000:0);
  function collect(){ const a={}; L.items.forEach((it,k)=>{ if(it.t==='code') return; const v=readAnswer(qlist.children[k],it); if(it.t==='mc'?v!==null:it.t==='fill'?v.some(x=>String(x).trim()):v.length) a[k]=v; }); return a; }
  function saveSess(){ if(!S.started||S.done) return; if(!S.running&&!S.dirty) return; S.dirty=false; store.set('sess.'+L.n,JSON.stringify({mode:S.mode,el:Math.round(elapsed()),a:collect(),rv:[...S.rv],at:Date.now()})); }
  const onHide=()=>{ if(document.visibilityState==='hidden') saveSess(); };
  document.addEventListener('visibilitychange',onHide); addEventListener('pagehide',saveSess);
  onLeave(()=>{ saveSess(); window.__e280Busy=false; document.removeEventListener('visibilitychange',onHide); removeEventListener('pagehide',saveSess); clearInterval(S.timer); Object.values(S.ws).forEach(w=>w.destroy()); });
  qlist.querySelectorAll('.qi').forEach(li=>{
    const k=+li.dataset.k, it=L.items[k];
    li.querySelectorAll('.ln').forEach(b=>b.onclick=()=>{ if(S.done) return; b.classList.toggle('sel'); b.setAttribute('aria-pressed',b.classList.contains('sel')); upd(); });
    li.querySelectorAll('input').forEach(i=>i.addEventListener('input',upd));
    li.querySelector('.chk').onclick=async()=>{ S.rv.add(k); S.dirty=true; if(it.t==='code'){ const v=await S.ws[k].run(); S.codeV[k]=v; feedback(li,it,gradeItem(it,null,v),true);} else feedback(li,it,gradeItem(it,readAnswer(li,it)),true); saveSess(); };
    li.querySelector('.show').onclick=()=>{ S.rv.add(k); S.dirty=true; if(it.t==='code'){ feedback(li,it,{f:0,v:S.codeV[k]},true); saveSess(); return; } const g=gradeItem(it,readAnswer(li,it)); feedback(li,it,g,true); saveSess(); };
    if(it.t==='code'){ S.ws[k]=makeWorkspace(li.querySelector('.lws'),{key:`lec${L.n}-${k}`,starter:it.starter,test:it.test,graded:true,runLabel:'Run tests',onResult:v=>{ S.codeV[k]=v; upd(); }}); li.querySelector('.chk').textContent='Run & check'; }
    ASK.mount(li,`lec${L.n}-${k}`,()=>lecCtx(L,it,k,li,S));
  });
  function answered(){ return L.items.filter((it,k)=>{ const li=qlist.children[k]; if(it.t==='code') return !!S.codeV[k]||!!store.get(`code.lec${L.n}-${k}`); const a=readAnswer(li,it); return it.t==='mc'?a!==null:it.t==='fill'?a.some(x=>x.trim()):a.length>0; }).length; }
  function upd(){ if(!tbar.hidden) $('[data-k=ans]').textContent=`${answered()} / ${L.items.length} answered`; if(S.started&&!S.done){ S.dirty=true; saveSess(); } }
  function tick(){ const el=elapsed(); if(S.mode==='test'){ const left=L.minutes*60-el; clock.textContent=fmtT(left); clock.classList.toggle('low',left<60); if(left<=0) submit(true); } else clock.textContent=fmtT(el); }
  function restore(s){
    Object.entries(s.a||{}).forEach(([k,v])=>{ const it=L.items[k], li=qlist.children[k]; if(!it||!li) return;
      if(it.t==='mc'){ const i=li.querySelector(`input[value="${+v}"]`); if(i) i.checked=true; }
      if(it.t==='multi') (v||[]).forEach(j=>{ const i=li.querySelector(`input[value="${+j}"]`); if(i) i.checked=true; });
      if(it.t==='lines') (v||[]).forEach(j=>{ const b=li.querySelector(`.ln[data-l="${+j}"]`); if(b){ b.classList.add('sel'); b.setAttribute('aria-pressed','true'); } });
      if(it.t==='fill') li.querySelectorAll('[data-b]').forEach((inp,j)=>{ inp.value=(v||[])[j]||''; });
    });
    (s.rv||[]).forEach(k=>{ const it=L.items[k], li=qlist.children[k]; if(!it||!li) return; S.rv.add(+k); if(it.t==='code') return; feedback(li,it,gradeItem(it,readAnswer(li,it)),true); });
  }
  function run(){ S.t0=Date.now(); S.running=true; clearInterval(S.timer); tick(); S.timer=setInterval(tick,500); pbox.hidden=true; qlist.hidden=false; $('[data-k=pause]').textContent='⏸ Pause'; $('[data-k=pause]').disabled=false; window.__e280Busy=true; }
  function pause(){ if(!S.running||S.done) return; S.acc=elapsed(); S.running=false; clearInterval(S.timer); S.dirty=true; saveSess();
    $('[data-k=pause]').textContent='▶ Resume'; pbox.hidden=false; qlist.hidden=true;
    $('[data-k=pausemsg]').textContent=`${answered()} of ${L.items.length} answered · ${S.mode==='test'?fmtT(Math.max(0,L.minutes*60-S.acc))+' left on the clock':fmtT(S.acc)+' elapsed'}. Saved — resume any time.`; pbox.scrollIntoView({block:'nearest'}); }
  function begin(mode,s){
    S.mode=mode; S.acc=s?s.el||0:0; S.started=true; S.done=false;
    const rb=$('[data-k=resumebox]'); if(rb) rb.hidden=true; $('.startbox').hidden=true; tbar.hidden=false; qlist.classList.toggle('testmode',S.mode==='test');
    $('[data-k=mode]').textContent=S.mode==='test'?`Timed test · ${L.minutes} min`:'Practice';
    if(s) restore(s);
    run(); S.dirty=true; upd();
    if(focusK!=null&&qlist.children[focusK]){ const q=qlist.children[focusK]; q.classList.add('focus'); setTimeout(()=>q.classList.remove('focus'),2500); q.scrollIntoView({block:'start'}); } else qlist.scrollIntoView();
  }
  $('[data-k=start]').onclick=()=>begin(document.querySelector('input[name=mode]:checked').value,null);
  const rs=$('[data-k=resume]'); if(rs) rs.onclick=()=>begin(sess.mode,sess);
  const ds=$('[data-k=discard]'); if(ds) ds.onclick=()=>{ store.set('sess.'+L.n,null); sess=null; $('[data-k=resumebox]').remove(); $('.startbox').hidden=false; };
  $('[data-k=pause]').onclick=()=>{ if(S.running) pause(); else run(); };
  $('[data-k=unpause]').onclick=()=>run();
  $('[data-k=submit]').onclick=()=>submit(false);
  if(focusK!=null){ if(sess) begin(sess.mode,sess); else begin('practice',null); }
  async function submit(timeUp){
    if(S.done) return; const used=Math.min(elapsed(), S.mode==='test'?L.minutes*60:1e9);
    S.done=true; S.running=false; clearInterval(S.timer); window.__e280Busy=false; store.set('sess.'+L.n,null);
    pbox.hidden=true; qlist.hidden=false; $('[data-k=pause]').disabled=true;
    const res=$('[data-k=result]'); res.innerHTML=`<div class="verdict run">${timeUp?'Time is up. ':''}Grading…</div>`; res.scrollIntoView({block:'nearest'});
    $('[data-k=submit]').disabled=true;
    for(const [k,it] of L.items.entries()){ if(it.t==='code'&&S.ws[k]){ const v=S.ws[k].last; if(!v||v.code!==S.ws[k].code||v.verdict==='Could not run'){ res.innerHTML=`<div class="verdict run">Grading… compiling question ${k+1}</div>`; S.codeV[k]=await S.ws[k].run(); } } }
    let got=0; const rows=[];
    L.items.forEach((it,k)=>{ const li=qlist.children[k]; const g=gradeItem(it,readAnswer(li,it),S.codeV[k]); const p=itemPts(it); got+=g.f*p; feedback(li,it,g,true); rows.push({k,it,g,p}); li.classList.add(g.f>=1?'right':g.f>0?'part':'miss'); });
    qlist.querySelectorAll('input').forEach(i=>i.disabled=true); qlist.classList.add('graded');
    const pct=Math.round(got/total*100);
    const r=lecRec(L.n)||{}; r.n=(r.n||0)+1; r.last={pct,time:used,mode:S.mode,date:new Date().toLocaleDateString()}; if(!r.best||pct>r.best.pct||(pct===r.best.pct&&used<r.best.time)) r.best=r.last; store.set('lec.'+L.n,JSON.stringify(r));
    const miss=rows.filter(x=>x.g.f<1);
    store.set('lm.'+L.n,miss.length?JSON.stringify(miss.map(x=>x.k)):null);
    res.innerHTML=`<div class="score"><div class="big ${pct>=80?'ok':pct>=60?'warn':'bad'}">${pct}%</div><div><b>${Math.round(got*10)/10} / ${total} points</b> · time ${fmtT(used)}${S.mode==='test'?` of ${L.minutes}:00`:''}<br>${pct>=80?'Strong. Retake as a timed test to lock it in.':pct>=60?'Close. Review the missed questions below, then retake.':'Re-read the slides for the missed questions, run the matching simulators, then retake.'}</div></div>
    ${miss.length?`<div class="lbl">Review these (${miss.length}) · also saved to your Review page</div><ul class="misslist">${miss.map(x=>`<li><a href="#" data-q="q${L.n}-${x.k}">Q${x.k+1} · ${esc(x.it.q.slice(0,90))}${x.it.q.length>90?'…':''}</a> <span class="muted">${Math.round(x.g.f*x.p*10)/10} / ${x.p}</span> ${FLAG.btn(`lec${L.n}-${x.k}`)}</li>`).join('')}</ul>`:'<p class="ok">Every question fully correct.</p>'}
    <div class="row"><button class="pri" data-k="retake">Retake</button><a class="btn" href="#review">Review page</a><a class="btn" href="#lectures">All lectures</a>${LECTURES.find(x=>x.n===L.n+1)?`<a class="btn" href="#lec-${L.n+1}">Lecture ${L.n+1} →</a>`:''}</div>`;
    res.querySelectorAll('[data-q]').forEach(a=>a.onclick=e=>{e.preventDefault(); document.getElementById(a.dataset.q).scrollIntoView({behavior:'smooth'});});
    res.querySelector('[data-k=retake]').onclick=()=>{ focusK=null; showLecture(L); };
    $('[data-k=ans]').textContent=`${pct}% · graded`;
  }
}

/* ---------- Review: paused sessions, flags, misses, wrong drills, drafts ---------- */
function rvLabel(id){
  let m=/^lec(.+)-(\d+)$/.exec(id);
  if(m){ const L=LECTURES.find(x=>String(x.n)===m[1]); const it=L&&L.items[+m[2]]; if(it) return {href:`#lec-${L.n}/q-${m[2]}`, t:it.q, sub:`Lecture ${L.n} · Q${+m[2]+1} · ${L.title}`}; }
  if(id.startsWith('prob-')){ const p=probById(id.slice(5)); if(p) return {href:'#solve-'+p.id, t:p.t, sub:`Practice problem · ${p.diff} · ${TOPICS[p.topic]||''}`}; }
  if(id.startsWith('drill-')){ const d=DRILLS.find(x=>x.id===id.slice(6)); if(d) return {href:'#drill-'+d.id, t:(d.code.split('\n').find(l=>l.trim()&&!l.startsWith('#'))||d.code).trim().slice(0,80), sub:`Drill · ${TOPICS[d.topic]||d.topic} · ${d.kind==='compile'?'does it compile?':d.kind==='ub'?'defined or not?':'what prints?'}`}; }
  return null;
}
const rvRow=(r,extra)=>`<li${extra&&extra.flag?` data-rvflag`:''}><div class="rvt"><a href="${r.href}">${esc(r.t.length>110?r.t.slice(0,110)+'…':r.t)}</a><span class="muted">${esc(r.sub)}</span></div>${extra&&extra.html||''}</li>`;
V.review=()=>{
  const paused=LECTURES.map(L=>{ let s=null; try{s=JSON.parse(store.get('sess.'+L.n)||'null');}catch(e){} return s&&{L,s}; }).filter(Boolean).sort((a,b)=>(b.s.at||0)-(a.s.at||0));
  const flags=SYNC.keys('f.').map(k=>({id:k.slice(2),at:+store.get(k)||0})).sort((a,b)=>b.at-a.at).map(f=>({f,r:rvLabel(f.id)})).filter(x=>x.r);
  const missed=[]; LECTURES.forEach(L=>{ let ks=[]; try{ks=JSON.parse(store.get('lm.'+L.n)||'[]');}catch(e){} ks.forEach(k=>{ const r=rvLabel(`lec${L.n}-${k}`); if(r) missed.push({id:`lec${L.n}-${k}`,r}); }); });
  const wrong=DRILLS.filter(d=>store.get('d.'+d.id)==='0');
  const drafts=PROBS.filter(p=>store.get('code.prob-'+p.id)&&store.get('p.'+p.id)!=='solved');
  const empty=msg=>`<p class="rvempty">${msg}</p>`;
  return `<section class="band"><h1>Review</h1><p class="lede">Everything you've paused, flagged or missed, in one place. It's saved on this computer, so it's the same in any browser here.</p>
  <div class="rvsec"><h2>⏸ Paused sessions <span class="muted">${paused.length}</span></h2>${paused.length?`<ul class="rvlist">${paused.map(({L,s})=>`<li><div class="rvt"><a href="#lec-${L.n}">Lecture ${L.n} · ${esc(L.title)}</a><span class="muted">${s.mode==='test'?'Timed test · '+fmtT(Math.max(0,L.minutes*60-s.el))+' left':'Practice · '+fmtT(s.el)+' elapsed'} · ${Object.keys(s.a||{}).length} of ${L.items.length} touched${s.at?' · '+new Date(s.at).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):''}</span></div><a class="btn pri" href="#lec-${L.n}">Resume</a></li>`).join('')}</ul>`:empty('No paused sets. Hit ⏸ Pause during any lecture set (or just close the tab) and it will wait for you here.')}</div>
  <div class="rvsec"><h2>⚑ Flagged <span class="muted">${flags.length}</span></h2>${flags.length?`<ul class="rvlist">${flags.map(({f,r})=>rvRow(r,{flag:1,html:FLAG.btn(f.id)})).join('')}</ul>`:empty('Nothing flagged yet. Use ⚐ Flag on any lecture question, practice problem or drill to save it here.')}</div>
  <div class="rvsec"><h2>✗ Missed on your last graded attempt <span class="muted">${missed.length}</span></h2>${missed.length?`<ul class="rvlist">${missed.map(x=>rvRow(x.r,{html:FLAG.btn(x.id)})).join('')}</ul>`:empty('Submit a lecture set for a grade and any questions you miss show up here.')}</div>
  <div class="rvsec"><h2>Drills you got wrong <span class="muted">${wrong.length}</span></h2>${wrong.length?`<ul class="rvlist">${wrong.map(d=>rvRow(rvLabel('drill-'+d.id),{html:`<button class="mini" data-redo="${esc(d.id)}">Try again</button>`})).join('')}</ul>`:empty('No missed drills.')}</div>
  <div class="rvsec"><h2>Problems in progress <span class="muted">${drafts.length}</span></h2>${drafts.length?`<ul class="rvlist">${drafts.map(p=>rvRow(rvLabel('prob-'+p.id),{html:`<a class="btn" href="#solve-${p.id}">Continue</a>`})).join('')}</ul>`:empty('No unfinished drafts.')}</div>
  </section>`;
};
function bindReview(){
  document.querySelectorAll('[data-redo]').forEach(b=>b.onclick=()=>{ store.set('d.'+b.dataset.redo,null); location.hash='#drill-'+b.dataset.redo; });
}
SYNC.onRemote(()=>{
  const a=document.activeElement;
  if(window.__e280Busy) return;
  if(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  if(document.querySelector('.askp:not([hidden])')) return;
  const y=scrollY; route(); scrollTo(0,y);
});

window.addEventListener('hashchange',route);
route();
}
})();

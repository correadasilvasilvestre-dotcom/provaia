const $ = (id) => document.getElementById(id);
let selectedFile = null, quiz = null, answers = [], current = 0;

const views = ["homeView","quizView","resultView","historyView"];
function showView(name) {
  views.forEach(v => $(v).classList.toggle("hidden", v !== name+"View"));
  $("crumb").textContent = ({home:"Visão geral",quiz:"Questionário",result:"Resultado",history:"Meu histórico"})[name];
  document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.view === name));
  window.scrollTo({top:0,behavior:"smooth"});
}
document.querySelectorAll(".nav-item").forEach(b => b.addEventListener("click", () => {
  if (b.dataset.view === "history") renderHistory();
  showView(b.dataset.view);
}));
$("pdfInput").addEventListener("change", e => setFile(e.target.files[0]));
function setFile(file) {
  if (!file) return;
  $("uploadError").textContent = "";
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) { $("uploadError").textContent = "Selecione um arquivo PDF válido."; return; }
  if (file.size > 20*1024*1024) { $("uploadError").textContent = "O arquivo ultrapassa o limite de 20 MB."; return; }
  selectedFile = file; $("fileTitle").textContent = file.name; $("fileHint").textContent = `${(file.size/1024/1024).toFixed(2)} MB · PDF selecionado`; $("generateBtn").disabled = false;
}
const dz = $("dropzone");
["dragenter","dragover"].forEach(ev => dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add("drag")}));
["dragleave","drop"].forEach(ev => dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove("drag")}));
dz.addEventListener("drop", e => setFile(e.dataTransfer.files[0]));

$("generateBtn").addEventListener("click", async () => {
  if (!selectedFile) return;
  $("uploadError").textContent = ""; $("loadingOverlay").classList.remove("hidden");
  try {
    const form = new FormData(); form.append("pdf", selectedFile);
    const response = await fetch("/api/generate-quiz", {method:"POST",body:form});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Falha ao gerar questionário.");
    quiz = data; answers = Array(quiz.questions.length).fill(null); current = 0;
    $("quizTitle").textContent = quiz.title || selectedFile.name.replace(/\.pdf$/i,"");
    $("quizSummary").textContent = quiz.summary || "Responda com atenção. Ao finalizar, você receberá sua avaliação.";
    renderQuestion(); showView("quiz");
  } catch (err) { $("uploadError").textContent = err.message; }
  finally { $("loadingOverlay").classList.add("hidden"); }
});

function renderQuestion() {
  const q = quiz.questions[current], total = quiz.questions.length;
  $("questionCount").textContent = `${String(current+1).padStart(2,"0")} / ${String(total).padStart(2,"0")}`;
  $("questionNumber").textContent = `QUESTÃO ${String(current+1).padStart(2,"0")}`;
  $("topicTag").textContent = q.topic || "Revisão";
  $("questionText").textContent = q.question;
  $("progressBar").style.width = `${((current+1)/total)*100}%`;
  $("optionsList").innerHTML = "";
  q.options.forEach((option,i) => {
    const btn = document.createElement("button"); btn.className = "option"+(answers[current]===i?" selected":"");
    const key = document.createElement("span"); key.className="option-key"; key.textContent=String.fromCharCode(65+i);
    const text = document.createElement("span"); text.textContent=option;
    btn.append(key,text); btn.addEventListener("click",()=>{answers[current]=i;renderQuestion()});
    $("optionsList").append(btn);
  });
  $("prevBtn").disabled = current===0; $("prevBtn").style.opacity=current===0?".4":"1";
  $("nextBtn").classList.toggle("hidden",current===total-1); $("finishBtn").classList.toggle("hidden",current!==total-1);
}
$("prevBtn").addEventListener("click",()=>{if(current>0){current--;renderQuestion()}});
$("nextBtn").addEventListener("click",()=>{if(answers[current]===null){alert("Marque uma alternativa antes de continuar.");return}current++;renderQuestion()});
$("finishBtn").addEventListener("click",finishQuiz);
$("backHome").addEventListener("click",()=>showView("home"));

function finishQuiz() {
  const unanswered = answers.filter(a=>a===null).length;
  if(unanswered && !confirm(`Você deixou ${unanswered} questão(ões) sem resposta. Deseja finalizar mesmo assim?`)) return;
  const qs=quiz.questions, correct=qs.filter((q,i)=>answers[i]===q.correctIndex).length, wrong=qs.length-correct, percent=Math.round(correct/qs.length*100);
  $("scoreNumber").innerHTML=`${percent}<span>%</span>`;
  $("scoreCaption").textContent=percent>=80?"Excelente desempenho!":percent>=60?"Bom trabalho! Continue evoluindo.":"Cada erro é uma oportunidade de aprender.";
  $("scoreRing").style.background=`conic-gradient(var(--purple) ${percent}%, #efedff 0)`;
  $("correctStat").textContent=correct; $("wrongStat").textContent=wrong; $("totalStat").textContent=qs.length;
  const topicMap={};
  qs.forEach((q,i)=>{const t=q.topic||"Revisão geral";topicMap[t]??={total:0,wrong:0};topicMap[t].total++;if(answers[i]!==q.correctIndex)topicMap[t].wrong++});
  const weak=Object.entries(topicMap).filter(([,v])=>v.wrong>0).sort((a,b)=>b[1].wrong-a[1].wrong);
  const strong=Object.entries(topicMap).filter(([,v])=>v.wrong===0);
  let feedback=`<div class="feedback-body">${percent>=80?"Você demonstrou ótimo domínio do conteúdo. Mantenha a consistência com revisões periódicas.":percent>=60?"Você já tem uma boa base. Agora vale concentrar sua revisão nos tópicos em que houve erros.":"Use este resultado como diagnóstico: revise os conceitos fundamentais e tente outro simulado depois da revisão."}</div>`;
  if(weak.length) feedback+=`<div class="feedback-body" style="margin-top:13px"><b>Priorize estes assuntos:</b></div><div class="topic-list">${weak.map(([t,v])=>`<span class="topic-chip">${escapeHtml(t)} · ${v.wrong} erro(s)</span>`).join("")}</div>`;
  if(strong.length) feedback+=`<div class="feedback-body" style="margin-top:13px"><b>Assuntos com bom desempenho:</b></div><div class="topic-list">${strong.map(([t])=>`<span class="topic-chip strong-topic">${escapeHtml(t)}</span>`).join("")}</div>`;
  if(!weak.length) feedback+=`<div class="feedback-body" style="margin-top:12px">Nenhum tópico teve erros. Experimente questões mais avançadas para aprofundar.</div>`;
  $("studyFeedback").innerHTML=feedback;
  $("reviewList").innerHTML=qs.map((q,i)=>{
    const ok=answers[i]===q.correctIndex, chosen=answers[i]===null?"Não respondida":q.options[answers[i]];
    return `<article class="review-item"><div class="review-item-head"><span>QUESTÃO ${String(i+1).padStart(2,"0")} · ${escapeHtml(q.topic||"REVISÃO")}</span><span style="color:${ok?"#299b73":"#d85e6d"}">${ok?"✓ CORRETA":"× "+(answers[i]===null?"EM BRANCO":"INCORRETA")}</span></div><h3>${escapeHtml(q.question)}</h3><div class="review-answer ${ok?"":"wrong"}">Sua resposta: <b>${escapeHtml(chosen)}</b></div><div class="review-answer">Resposta correta: <b>${escapeHtml(q.options[q.correctIndex])}</b></div><div class="explanation"><b>Entenda:</b> ${escapeHtml(q.explanation)}${q.needsReview?" <br><b>Nota:</b> A IA sinalizou que esta resposta merece conferência no material original.":""}</div></article>`;
  }).join("");
  const record={title:quiz.title||"Simulado",percent,correct,total:qs.length,date:new Date().toLocaleString("pt-BR")};
  const history=JSON.parse(localStorage.getItem("provaia-history")||"[]");history.unshift(record);localStorage.setItem("provaia-history",JSON.stringify(history.slice(0,30)));
  showView("result");
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function renderHistory(){
 const h=JSON.parse(localStorage.getItem("provaia-history")||"[]");
 $("historyList").innerHTML=h.length?h.map(x=>`<div class="history-entry"><div><b>${escapeHtml(x.title)}</b><small>${escapeHtml(x.date)} · ${x.correct}/${x.total} acertos</small></div><div class="history-score">${x.percent}%</div></div>`).join(""):`<div class="feedback-card"><p class="subtitle">Você ainda não concluiu nenhum simulado. Envie um PDF para começar!</p></div>`;
}
$("newQuiz").addEventListener("click",()=>{selectedFile=null;$("pdfInput").value="";$("fileTitle").textContent="Arraste seu PDF até aqui";$("fileHint").innerHTML='ou <u>clique para escolher um arquivo</u>';$("generateBtn").disabled=true;showView("home")});

const { cleanText } = require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/pdf-text');
console.log("Fee:", JSON.stringify(cleanText("Fee")));
console.log("Amount:", JSON.stringify(cleanText("Amount")));
console.log("Test:", /^fee$/i.test(cleanText("Fee")), /^amount$/i.test(cleanText("Amount")));

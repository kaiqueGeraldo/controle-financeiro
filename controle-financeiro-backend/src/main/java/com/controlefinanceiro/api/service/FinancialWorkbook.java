package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.summary.dto.ReportingCoverageDTO;
import com.controlefinanceiro.api.domain.transaction.*;
import com.controlefinanceiro.api.domain.transaction.dto.CashSummaryDTO;
import com.controlefinanceiro.api.domain.transaction.dto.TransactionResponseDTO;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.streaming.SXSSFSheet;
import org.apache.poi.xssf.streaming.SXSSFWorkbook;
import org.apache.poi.xssf.usermodel.*;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;

import static java.math.BigDecimal.ZERO;

/** One instance per export. Only the small summary and seven template rows stay in memory. */
final class FinancialWorkbook implements AutoCloseable {
    private static final String NAVY="1D375F", BLUE="31568E", INK="182E4E", GREEN="086C53",
            RED="AF3348", GOLD="855412", ICE="E5EEF9", WHITE="FFFFFF", GREY="F3F6FA";
    private static final String MONEY="\"R$\" #,##0.00;-\"R$\" #,##0.00;\"R$\" 0.00";
    private static final String SIGNED="\"+ \"#,##0.00;\"- \"#,##0.00;0.00";
    private static final BigDecimal LIMIT=new BigDecimal("999999999999.99");
    private static final DateTimeFormatter DAY=DateTimeFormatter.ofPattern("dd/MM/uuuu");
    private static final DateTimeFormatter TIME=DateTimeFormatter.ofPattern("HH:mm:ss");
    private final XSSFWorkbook template=new XSSFWorkbook();
    private final SXSSFWorkbook book;
    private final SXSSFSheet summary, movements, cards, notes, raw;
    private final CashSummaryDTO cash;
    private final boolean consolidated, includeCards;
    private final String period, scope;
    private final Map<String,BigDecimal> categories=new HashMap<>();
    private final PriorityQueue<Forecast> pending=new PriorityQueue<>(Forecast.ORDER.reversed());
    private BigDecimal expectedIn=ZERO, expectedOut=ZERO;
    private boolean unknownForecast;
    private int count, cardCount, forecasts;

    private record Forecast(LocalDate date, String label, String account, BigDecimal value, UUID id) {
        static final Comparator<Forecast> ORDER=Comparator.comparing(Forecast::date).thenComparing(Forecast::id);
    }

    FinancialWorkbook(CashSummaryDTO cash, ReportingCoverageDTO managerial, String period,
                      String scope, boolean consolidated, boolean includeCards) {
        this.cash=cash;
        this.period=period;
        this.scope=scope;
        this.consolidated=consolidated;
        this.includeCards=includeCards;
        for (String name : List.of("Resumo","Movimentações","Cartões","Cobertura","Dados completos"))
            template.createSheet(name);
        // Reserve the header before streaming. The projection is known only after the last page.
        for(int i=0;i<7;i++) template.getSheetAt(1).createRow(i);
        book=new SXSSFWorkbook(template,100,true,false);
        summary=sheet(0,NAVY,23,18,18,19,21,21,18,20);
        movements=sheet(1,GREEN,16,14,33,21,24,19,20,20);
        cards=sheet(2,"704694",29,20,38,24,24,17,22,41);
        notes=sheet(3,GOLD,106);
        raw=sheet(4,"576B84",42,30,39,23,24,19,21,22,24,22,22,22,24);
        header(movements,7,"Data","Hora","Descrição","Categoria","Conta","Tipo","Situação","Valor (R$)");
        header(cards,0,"Data da compra/estorno","Natureza","Descrição","Valor no consumo","Cartão","Parcela","Categoria","Referência da compra");
        if (!includeCards) cards.getRow(0).getCell(0).setCellValue("Cartões fora deste filtro");
        coverage(managerial);
    }

    private SXSSFSheet sheet(int index,String color,int... widths) {
        SXSSFSheet sheet=book.getSheetAt(index);
        template.getSheetAt(index).setTabColor(rgb(color));
        sheet.setDisplayGridlines(false);
        sheet.setZoom(index==4 ? 80 : 90);
        sheet.setFitToPage(true);
        sheet.getPrintSetup().setLandscape(true);
        sheet.getPrintSetup().setFitWidth((short)1);
        sheet.getPrintSetup().setFitHeight((short)0);
        for(int i=0;i<widths.length;i++) sheet.setColumnWidth(i,widths[i]*256);
        return sheet;
    }

    private record Format(String bg,String fg,boolean bold,int size,String number,HorizontalAlignment align,String accent){}
    private final Map<Format,CellStyle> styles=new HashMap<>();
    private static XSSFColor rgb(String hex) {
        return new XSSFColor(HexFormat.of().parseHex(hex),new DefaultIndexedColorMap());
    }
    private CellStyle style(String bg,String fg,boolean bold,int size,String number,HorizontalAlignment align,String accent) {
        return styles.computeIfAbsent(new Format(bg,fg,bold,size,number,align,accent),key->{
            XSSFCellStyle s=template.createCellStyle();
            XSSFFont font=template.createFont();
            font.setFontName("Calibri");
            font.setFontHeightInPoints((short)size);
            font.setBold(bold);
            font.setColor(rgb(fg));
            s.setFont(font);
            s.setFillForegroundColor(rgb(bg));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            s.setAlignment(align);
            if(align!=HorizontalAlignment.CENTER) s.setIndention((short)1);
            if(number!=null) s.setDataFormat(template.createDataFormat().getFormat(number));
            s.setShrinkToFit(true);
            if(accent!=null) {
                s.setBorderLeft(BorderStyle.MEDIUM);
                s.setLeftBorderColor(rgb(accent));
            }
            return s;
        });
    }
    private CellStyle text(String bg,String fg,boolean bold,int size){
        return style(bg,fg,bold,size,null,HorizontalAlignment.LEFT,null);
    }
    private static Row row(Sheet sheet,int n,int height){
        Row row=sheet.getRow(n);
        if(row==null) row=sheet.createRow(n);
        row.setHeightInPoints(height);
        return row;
    }
    private static Cell put(Row row,int column,Object value,CellStyle style) {
        Cell cell=row.createCell(column);
        cell.setCellStyle(style);
        if(value instanceof BigDecimal amount){
            if(amount.abs().compareTo(LIMIT)>0) cell.setCellValue(amount.toPlainString());
            else cell.setCellValue(amount.doubleValue());
        } else if(value instanceof LocalDate date) {
            if(date.getYear()>=1900) cell.setCellValue(date);
            else cell.setCellValue(date.format(DAY));
        } else cell.setCellValue(Objects.toString(value,"—"));
        return cell;
    }
    private static void span(Row row,int start,int end,Object value,CellStyle style){
        put(row,start,value,style);
        if(end>start) row.getSheet().addMergedRegion(new CellRangeAddress(row.getRowNum(),row.getRowNum(),start,end));
    }
    private void header(Sheet sheet,int index,String... labels){
        Row line=row(sheet,index,31);
        for(int i=0;i<labels.length;i++) put(line,i,labels[i],text(BLUE,WHITE,true,11));
        sheet.createFreezePane(0,index+1);
        sheet.setRepeatingRows(new CellRangeAddress(index,index,-1,-1));
    }
    private static String band(int index){return index%2==0 ? WHITE : GREY;}
    private CellStyle number(String bg,String fg,String format) {
        return style(bg,fg,true,11,format,HorizontalAlignment.RIGHT,null);
    }
    private CellStyle signed(String bg,BigDecimal v) {
        return number(bg,v==null || v.signum()==0 ? INK : v.signum()>0 ? GREEN : RED,SIGNED);
    }
    private static String coverageLabel(String state) {
        return switch (state) {
            case "COMPLETE" -> "completa";
            case "PARTIAL" -> "parcial";
            case "UNAVAILABLE" -> "indisponível";
            case "OUT_OF_RANGE" -> "fora da faixa";
            default -> "desconhecida";
        };
    }

    private void coverage(ReportingCoverageDTO c){
        String[] lines={"Cobertura: "+coverageLabel(c.state())+"   ·   "+c.state(), c.reason(), "Solicitado: "+c.requestedFrom()+" a "+c.requestedThrough(),
                "Base conhecida: "+Objects.toString(c.knownFrom(),"desconhecida")+"; referência: "+c.knownThrough(),
                "Fontes/fatos desconhecidos: "+c.unknownSources(),
                "Dados completos • A coluna C preserva os valores observados, mesmo acima de R$ 999.999.999.999,99.",
                "Fluxo de caixa • cobertura "+coverageLabel(cash.coverage().state()),cash.coverage().reason(),
                "A projeção soma ao fluxo realizado somente o restante das previsões em aberto.",
                "Transferências internas se anulam no consolidado. Por conta, cada movimento tem seu próprio sinal.",
                "Compras e estornos do cartão entram no consumo. Pagar a fatura afeta o caixa.",
                "Estornos de receitas são saídas. Estornos de despesas aparecem nas entradas.",
                "Movimentações • Valores com sinal indicam o efeito no caixa ou a parcela ainda prevista.",
                "Dados completos • Valores brutos, origens e efeitos individuais para conferência."};
        for(int i=0;i<lines.length;i++) put(row(notes,i,i==0?38:26),0,lines[i],
                i==0?text(NAVY,WHITE,true,17):i==6?text(ICE,NAVY,true,13):text(band(i),INK,false,11));
    }

    void financials(ReportingCoverageDTO coverage, DashboardService.PeriodTotals totals, BigDecimal balance, String filter){
        span(row(raw,0,38),0,12,"Resultado gerencial   ·   "+period,text(NAVY,WHITE,true,17));
        Row scopeRow=row(raw,1,31);
        put(scopeRow,0,filter,text(ICE,INK,false,11));
        put(scopeRow,1,"Total completo",text(ICE,INK,true,11));
        put(scopeRow,2,"Subtotal observado (decimal exato)",text(ICE,INK,true,11));
        span(scopeRow,3,12,"Os detalhes de cobertura estão na aba Cobertura.",text(ICE,NAVY,false,11));
        String[] labels={"Receitas realizadas:","Consumo e encargos (inclui cartão):","Resultado gerencial (não saldo bancário):",
                "Deste total, consumo líquido no cartão:","Resultado realizado de investimentos:"};
        BigDecimal[] values={totals.income(),totals.expense(),balance,totals.cardConsumption(),totals.investmentResult()};
        for(int i=0;i<values.length;i++){
            Row r=row(raw,i+2,23);
            BigDecimal v=values[i];
            put(r,0,labels[i],text(band(i),INK,true,11));
            String missing="Indisponível: "+(v==null?"custo desconhecido":coverage.reason())
                    +(v!=null && v.abs().compareTo(LIMIT)>0?" Fora da faixa monetária.":"");
            put(r,1,coverage.exact(v)==null?missing:v,number(band(i),BLUE,MONEY));
            put(r,2,v==null?"Indisponível: custo desconhecido":v.setScale(2).toPlainString(),text(band(i),INK,false,11));
        }
        header(raw,7,"Data","Hora","Descrição","Categoria","Conta","Tipo","Valor bruto do fato","Status","Origem",
                "Receita no resultado","Despesa no resultado","Caixa líquido do fato","Efeito assinado no caixa");
    }
    void card(LocalDate date, String nature, String description, BigDecimal amount,
              String card, String installment, String category, UUID reference){
        Row r=row(cards,++cardCount,24);
        String bg=band(cardCount-1);
        put(r,0,date.format(DAY),text(bg,INK,true,11));
        boolean refund=amount.signum()<0;
        put(r,1,nature,text(refund?"DDF3EB":"EEEAF8",refund?GREEN:"674198",true,11));
        put(r,2,description,text(bg,INK,false,11));
        put(r,3,amount,number(bg,refund?GREEN:INK,MONEY));
        put(r,4,card,text(bg,INK,true,11));
        put(r,5,installment,text(bg,INK,false,11));
        put(r,6,category,text(bg,INK,false,11));
        put(r,7,reference,text(bg,"526882",false,10));
    }

    private static String status(TransactionResponseDTO t){
        if(t.origin()==TransactionOrigin.REVERSAL) return "Estorno";
        if(t.origin()==TransactionOrigin.ACCOUNT_OPENING) return "Abertura";
        if(t.status()==null) return t.isPaid()?"Realizada":"Desconhecida";
        return switch(t.status()){
            case PENDING -> "Prevista";
            case PARTIALLY_SETTLED -> "Parcial";
            case SETTLED -> "Realizada";
            case REVERSED -> "Estornada";
            case CANCELLED -> "Cancelada";
            case FULFILLED -> "Já baixada";
        };
    }

    private BigDecimal movementAmount(TransactionResponseDTO t,Transaction original){
        boolean planned=t.status()==TransactionStatus.PENDING || t.status()==TransactionStatus.PARTIALLY_SETTLED;
        boolean transfer=t.type()==TransactionType.TRANSFER;
        boolean included=!transfer || !consolidated;
        TransferDirection direction=t.transferDirection();
        if(direction==null && original!=null && t.origin()==TransactionOrigin.REVERSAL)
            direction=original.getTransferDirection();
        BigDecimal delta=t.cashDelta();
        if(planned){
            boolean incoming=t.type()==TransactionType.INCOME || transfer && direction==TransferDirection.INBOUND;
            delta=transfer && direction==null?null:incoming?t.remainingAmount():t.remainingAmount().negate();
            if(included){
                forecasts++;
                if(delta==null) unknownForecast=true;
                else if(delta.signum()>0) expectedIn=expectedIn.add(delta);
                else expectedOut=expectedOut.subtract(delta);
                pending.add(new Forecast(t.date(),t.description(),t.accountName(),delta,t.id()));
                if(pending.size()>6) pending.poll();
            }
        } else {
            if(delta==null && direction!=null)
                delta=direction==TransferDirection.INBOUND?t.cashAmount().negate():t.cashAmount();
            if(included && delta!=null && delta.signum()<0)
                categories.merge(Objects.requireNonNullElse(t.categoryName(),"Geral"),delta.negate(),BigDecimal::add);
        }
        return delta;
    }

    void transaction(TransactionResponseDTO t,Transaction original,BigDecimal managementAmount){
        String bg=band(count);
        Row r=row(movements,8+count,24);
        Row full=row(raw,8+count++,24);
        String type=switch(t.type()){case INCOME -> "Receita";case EXPENSE -> "Despesa";case TRANSFER -> "Transferência";};
        String label=status(t);
        String time=t.time()==null?"—":t.time().format(TIME);
        BigDecimal delta=movementAmount(t,original);
        CellStyle base=text(bg,INK,false,11);
        put(r,0,t.date(),style(bg,INK,true,11,"dd/mm/yyyy",HorizontalAlignment.LEFT,null));
        put(full,0,t.date().format(DAY),base);
        for(Row line:List.of(r,full)){
            put(line,1,time,base);
            put(line,2,t.description(),base);
            put(line,3,Objects.requireNonNullElse(t.categoryName(),"Geral"),base);
            put(line,4,Objects.requireNonNullElse(t.accountName(),"-"),base);
            put(line,5,type,base);
        }
        boolean plan=t.status()==TransactionStatus.PENDING || t.status()==TransactionStatus.PARTIALLY_SETTLED;
        boolean paid=t.status()==TransactionStatus.SETTLED;
        put(r,6,label,style(plan?"FFF0CB":paid?"DDF3EB":ICE,plan?GOLD:paid?GREEN:INK,true,11,null,HorizontalAlignment.CENTER,null));
        put(r,7,delta,signed(bg,delta));
        CellStyle money=number(bg,INK,MONEY);
        put(full,6,t.amount(),money);
        put(full,7,t.status()==null?"UNKNOWN":t.status().name(),base);
        put(full,8,t.origin().name(),base);
        if(managementAmount!=null) put(full,t.type()==TransactionType.INCOME?9:10,managementAmount,money);
        put(full,11,t.cashAmount(),money);
        put(full,12,delta==null?"Indisponível: direção histórica desconhecida":plan?t.cashDelta():delta,money);
    }

    private void indicators(Sheet sheet,String title){
        var seen=cash.observed();
        String[] labels={"ENTRADAS REALIZADAS","SAÍDAS REALIZADAS","FLUXO LÍQUIDO","FLUXO PROJETADO"};
        String[] colors={GREEN,RED,BLUE,GOLD};
        BigDecimal[] values={seen.entries(),seen.exits(),seen.balance(),projection()};
        span(row(sheet,0,42),0,7,title+"   ·   "+period,text(NAVY,WHITE,true,19));
        span(row(sheet,1,25),0,7,scope+"     •     "+(cash.coverage().complete()?"Período coberto":"Valores registrados • cobertura "+coverageLabel(cash.coverage().state())),text(ICE,BLUE,false,11));
        row(sheet,2,10);
        Row top=row(sheet,3,23),bottom=row(sheet,4,32);
        for(int i=0;i<4;i++){
            span(top,2*i,2*i+1,labels[i],style(GREY,"485970",true,10,null,HorizontalAlignment.LEFT,colors[i]));
            span(bottom,2*i,2*i+1,values[i],style(GREY,colors[i],true,17,MONEY,HorizontalAlignment.LEFT,colors[i]));
        }
        row(sheet,5,10);
    }

    private BigDecimal projection(){
        return unknownForecast?null:cash.observed().balance().add(expectedIn).subtract(expectedOut);
    }

    private void overview(){
        indicators(summary,"Resumo financeiro");
        Row titles=row(summary,6,31);
        span(titles,0,3,"Para onde foi o dinheiro",text(WHITE,NAVY,true,14));
        span(titles,5,7,"Projeção do período",text(WHITE,NAVY,true,14));
        Row heads=row(summary,7,26);
        CellStyle h=text(BLUE,WHITE,true,11);
        put(heads,0,"Categoria",h);
        span(heads,1,2,"Participação",h);
        put(heads,3,"Saídas (R$)",h);
        span(heads,5,6,"Composição",h);
        put(heads,7,"Valor (R$)",h);
        var ranked=categories.entrySet().stream()
                .sorted(Map.Entry.<String,BigDecimal>comparingByValue().reversed().thenComparing(Map.Entry::getKey))
                .limit(6).toList();
        BigDecimal sum=categories.values().stream().reduce(ZERO,BigDecimal::add);
        BigDecimal rest=sum;
        String[] labels={"Fluxo realizado","Entradas previstas","Saídas previstas","Fluxo projetado"};
        BigDecimal[] amounts={cash.observed().balance(),expectedIn,expectedOut.negate(),projection()};
        int groups=Math.min(categories.size(),6);
        for(int i=0;i<7;i++){
            Row r=row(summary,8+i,24);
            String bg=band(i);
            if(i<groups){
                boolean other=i==5 && categories.size()>6;
                BigDecimal amount=other?rest:ranked.get(i).getValue();
                rest=rest.subtract(amount);
                put(r,0,other?"Demais categorias":ranked.get(i).getKey(),text(bg,INK,true,11));
                BigDecimal share=amount.divide(sum,10,RoundingMode.HALF_UP);
                put(r,1,share,number(bg,BLUE,"0.0%"));
                put(r,2,share,number(bg,BLUE,";;;"));
                put(r,3,amount,number(bg,INK,"#,##0.00"));
            } else if(i==groups){
                span(r,0,2,groups==0?"Sem saídas registradas":"Total de saídas de caixa",text(ICE,NAVY,true,11));
                put(r,3,sum,number(ICE,NAVY,"#,##0.00"));
            }
            if(i<4){
                String color=i==3?ICE:bg;
                span(r,5,6,labels[i],text(color,INK,true,11));
                put(r,7,amounts[i],signed(color,amounts[i]));
            }
            if(i==4) span(r,5,7,unknownForecast?"Projeção indisponível • direção desconhecida":"Fluxo realizado + previsões em aberto",text(GREY,INK,false,11));
            if(i==5) span(r,5,7,"O saldo inicial não entra no cálculo.",text(GREY,INK,false,11));
        }
        if(groups>0){
            var formatting=summary.getSheetConditionalFormatting();
            var rule=formatting.createConditionalFormattingRule(rgb("497ABA"));
            var bar=rule.getDataBarFormatting();
            bar.setIconOnly(true);
            bar.getMinThreshold().setRangeType(ConditionalFormattingThreshold.RangeType.NUMBER);
            bar.getMinThreshold().setValue(0d);
            bar.getMaxThreshold().setRangeType(ConditionalFormattingThreshold.RangeType.NUMBER);
            bar.getMaxThreshold().setValue(1d);
            formatting.addConditionalFormatting(new CellRangeAddress[]{new CellRangeAddress(8,7+groups,2,2)},rule);
        }
        span(row(summary,15,30),0,7,"Previsões em aberto   ·   "+forecasts+(forecasts>6?"   /   6 mais antigas":""),text(WHITE,NAVY,true,14));
        Row header=row(summary,16,24);
        put(header,0,"Data",h);
        span(header,1,3,"Descrição",h);
        span(header,4,5,"Conta",h);
        span(header,6,7,"Valor previsto (R$)",h);
        int n=17;
        if(pending.isEmpty()) span(row(summary,n,25),0,7,"Sem previsões em aberto para este filtro.",text(GREY,INK,false,11));
        for(Forecast item:pending.stream().sorted(Forecast.ORDER).toList()){
            String bg=band(n-17);
            Row r=row(summary,n++,25);
            put(r,0,item.date(),style(bg,INK,true,11,"dd/mm/yyyy",HorizontalAlignment.LEFT,null));
            span(r,1,3,item.label(),text(bg,INK,false,11));
            span(r,4,5,item.account(),text(bg,INK,false,11));
            span(r,6,7,item.value(),signed(bg,item.value()));
        }
    }

    byte[] finish() throws IOException {
        overview();
        Sheet top=template.getSheetAt(1);
        indicators(top,"Movimentações");
        span(row(top,6,27),0,7,"Extrato do período   ·   "+count+" registros",text(WHITE,NAVY,true,13));
        for(Sheet sheet:List.of(movements,raw))
            sheet.setAutoFilter(new CellRangeAddress(7,7+count,0,sheet==raw?12:7));
        if(cardCount==0 && includeCards)
            cards.getRow(0).getCell(0).setCellValue("Sem compras ou estornos");
        cards.setAutoFilter(new CellRangeAddress(0,cardCount,0,7));
        var out=new ByteArrayOutputStream();
        book.write(out);
        return out.toByteArray();
    }

    @Override public void close() throws IOException {book.close();}
}

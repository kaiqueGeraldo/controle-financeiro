package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.account.Account;
import com.controlefinanceiro.api.domain.account.AccountRepository;
import com.controlefinanceiro.api.domain.account.AccountType;
import com.controlefinanceiro.api.domain.transaction.Transaction;
import com.controlefinanceiro.api.domain.transaction.TransactionOrigin;
import com.controlefinanceiro.api.domain.transaction.TransactionRepository;
import com.controlefinanceiro.api.domain.transaction.TransactionType;
import com.controlefinanceiro.api.domain.transaction.dto.CreateTransactionDTO;
import com.controlefinanceiro.api.domain.transaction.dto.SettleTransactionDTO;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.domain.user.UserRepository;
import com.controlefinanceiro.api.support.PostgresIntegrationTest;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.UUID;
import java.util.stream.IntStream;

import static com.controlefinanceiro.api.domain.transaction.TransactionType.EXPENSE;
import static com.controlefinanceiro.api.domain.transaction.TransactionType.INCOME;
import static org.assertj.core.api.Assertions.assertThat;

@Transactional
class FinancialWorkbookIntegrationTest extends PostgresIntegrationTest {
    private static final LocalDate DAY = LocalDate.of(2026, 9, 7);

    @Autowired UserRepository users;
    @Autowired AccountRepository accounts;
    @Autowired TransactionRepository transactions;
    @Autowired TransactionService ledger;

    @Test
    void workbookSeparatesForecastsFromCashAndRestrictsEveryViewToItsOwner() throws Exception {
        var owner = user();
        var account = account(owner, "Principal");
        add(account, DAY, "=1+2", INCOME, "100.01", true);
        add(account, DAY, "Mercado", EXPENSE, "20.02", true);
        add(account, DAY, "Internet", EXPENSE, "9.99", false);
        add(account, DAY, "Reembolso", INCOME, "10.00", false);
        add(account, DAY.plusMonths(1), "Fora do período", EXPENSE, "300.00", true);
        add(account(user(), "Outra titularidade"), DAY, "Privado", INCOME, "400.00", true);
        transactions.flush();

        try (var book = export(owner, null, null)) {
            assertThat(IntStream.range(0, book.getNumberOfSheets()).mapToObj(book::getSheetName).toList())
                    .containsExactly("Resumo", "Movimentações", "Cartões", "Cobertura", "Dados completos");
            for (var sheet : book) {
                for (var row : sheet) {
                    for (var cell : row) {
                        assertThat(cell.getCellType()).isNotEqualTo(CellType.FORMULA);
                        if (cell.getCellType() == CellType.STRING) {
                            assertThat(cell.getStringCellValue()).doesNotContain("Privado", "Outra titularidade", "Fora do período");
                        }
                    }
                }
            }
            indicators(book, 100.01, 20.02, 79.99, 80.00);
            var movements = book.getSheet("Movimentações");
            assertThat(movements.getLastRowNum()).isEqualTo(11);
            assertThat(movements.getPaneInformation().isFreezePane()).isTrue();
            assertThat(movements.getPaneInformation().getHorizontalSplitPosition()).isEqualTo((short) 8);
            assertThat(movements.getCTWorksheet().getAutoFilter().getRef()).isEqualTo("A8:H12");
            assertThat(book.getSheet("Dados completos").getCTWorksheet().getAutoFilter().getRef()).isEqualTo("A8:M12");
            var amounts = new HashMap<String, Double>();
            for (int index = 8; index <= 11; index++) {
                var row = movements.getRow(index);
                var day = row.getCell(0);
                assertThat(day.getCellType()).isEqualTo(CellType.NUMERIC);
                assertThat(DateUtil.isCellDateFormatted(day)).isTrue();
                assertThat(day.getLocalDateTimeCellValue().toLocalDate()).isEqualTo(DAY);
                amounts.put(row.getCell(2).getStringCellValue(), row.getCell(7).getNumericCellValue());
            }
            assertThat(amounts).hasSize(4).containsEntry("=1+2", 100.01).containsEntry("Mercado", -20.02)
                    .containsEntry("Internet", -9.99).containsEntry("Reembolso", 10.00);
            assertThat(book.getSheet("Dados completos").getLastRowNum()).isEqualTo(11);
        }
    }

    @Test
    void accountAndTypeFiltersPreserveAllRowsAcrossThePageAndStreamingBoundaries() throws Exception {
        var owner = user();
        var account = account(owner, "Selecionada");
        var other = account(owner, "Secundária");
        add(other, DAY, "Fora da conta", INCOME, "88.00", true);
        add(account, DAY, "Fora do tipo", EXPENSE, "10.00", true);
        for (int i = 0; i < 501; i++) {
            add(account, DAY, "Linha " + i, INCOME, "0.01", true);
        }
        transactions.flush();
        try (var book = export(owner, INCOME, account.getId())) {
            indicators(book, 5.01, 0, 5.01, 5.01);
            var expected = IntStream.range(0, 501).mapToObj(i -> "Linha " + i).toList();
            for (Sheet sheet : new Sheet[]{book.getSheet("Movimentações"), book.getSheet("Dados completos")}) {
                assertThat(sheet.getLastRowNum()).isEqualTo(508);
                assertThat(IntStream.rangeClosed(8, 508)
                        .mapToObj(i -> sheet.getRow(i).getCell(2).getStringCellValue()).toList())
                        .containsExactlyInAnyOrderElementsOf(expected);
            }
        }
    }

    @Test
    void forecastCountsOnlyItsOutstandingPartAndIgnoresCancelledItems() throws Exception {
        var owner = user();
        var account = account(owner, "Principal");
        account.setBalance(new BigDecimal("500.00"));
        var forecast = add(account, DAY, "Parcial", EXPENSE, "100.00", false);
        add(account, DAY, "Cancelada", INCOME, "600.00", false).cancelForecast();
        transactions.flush();
        ledger.settle(forecast.getId(), new SettleTransactionDTO(new BigDecimal("40.01"), DAY, null), owner);
        try (var book = export(owner, null, null)) {
            indicators(book, 0, 40.01, -40.01, -100);
            var sheet = book.getSheet("Movimentações");
            var pending = IntStream.rangeClosed(8, sheet.getLastRowNum()).mapToObj(sheet::getRow)
                    .filter(row -> row.getCell(2).getStringCellValue().equals("Parcial")).findFirst().orElseThrow();
            assertThat(pending.getCell(7).getNumericCellValue()).isEqualTo(-59.99);
        }
    }

    @Test
    void internalTransferIsNeutralInConsolidatedCashButSignedPerAccount() throws Exception {
        var owner = user();
        var source = account(owner, "Origem");
        source.setBalance(new BigDecimal("500.00"));
        var destination = account(owner, "Destino");
        accounts.flush();
        ledger.create(new CreateTransactionDTO("Entre contas", new BigDecimal("100.01"), DAY, null,
                TransactionType.TRANSFER, source.getId(), null, true, destination.getId(), BigDecimal.ZERO), owner);
        try (var book = export(owner, null, null)) {
            indicators(book, 0, 0, 0, 0);
            assertThat(book.getSheet("Movimentações").getLastRowNum()).isEqualTo(9);
        }
        try (var book = export(owner, null, source.getId())) {
            indicators(book, 0, 100.01, -100.01, -100.01);
        }
        try (var book = export(owner, null, destination.getId())) {
            indicators(book, 100.01, 0, 100.01, 100.01);
        }
    }

    private static void indicators(XSSFWorkbook book, double in, double out, double net, double forecast) {
        for (String name : new String[]{"Resumo", "Movimentações"}) {
            var row = book.getSheet(name).getRow(4);
            assertThat(row.getCell(0).getNumericCellValue()).isEqualTo(in);
            assertThat(row.getCell(2).getNumericCellValue()).isEqualTo(out);
            assertThat(row.getCell(4).getNumericCellValue()).isEqualTo(net);
            assertThat(row.getCell(6).getNumericCellValue()).isEqualTo(forecast);
        }
    }

    private XSSFWorkbook export(User owner, TransactionType type, UUID accountId) throws Exception {
        return new XSSFWorkbook(new ByteArrayInputStream(ledger.exportToExcel(owner, 9, 2026, type, accountId)));
    }

    private User user() {
        var user = new User();
        user.setNome("Teste de exportação");
        user.setEmail(UUID.randomUUID() + "@example.invalid");
        user.setSenha("synthetic");
        return users.save(user);
    }

    private Account account(User owner, String name) {
        var account = new Account();
        account.setUser(owner);
        account.setName(name);
        account.setBalance(BigDecimal.ZERO);
        account.setType(AccountType.CHECKING);
        return accounts.save(account);
    }

    private Transaction add(Account account, LocalDate date, String description, TransactionType type, String amount, boolean paid) {
        var tx = new Transaction();
        tx.setUser(account.getUser());
        tx.setAccount(account);
        tx.setDescription(description);
        tx.setAmount(new BigDecimal(amount));
        tx.setType(type);
        tx.setOrigin(TransactionOrigin.USER);
        tx.setDate(date);
        tx.setCreatedAt(date.atTime(10, 0));
        tx.setPaid(paid);
        return transactions.save(tx);
    }
}
